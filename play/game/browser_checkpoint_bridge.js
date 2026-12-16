"use strict";

const demoIntroKey = "life-on-a-margin:first-trade-intro:v1";

// Loaded by the Web game shell from the local export directory.
globalThis.LifeOnAMarginCheckpoints = Object.freeze({
	hasAcknowledgedDemoIntro() {
		try {
			return globalThis.localStorage.getItem(demoIntroKey) === "1";
		} catch (_) {
			return false;
		}
	},
	acknowledgeDemoIntro() {
		try {
			globalThis.localStorage.setItem(demoIntroKey, "1");
		} catch (_) {
			// A disabled or full preference store must not interrupt play or saves.
		}
	},
	create: function createCheckpointBridge() {
		const databaseName = "life-on-a-margin-checkpoints";
		const storeName = "slots";
		const lockName = "life-on-a-margin-save-writer";
		const maxBytes = 8 * 1024 * 1024;
		const maxGeneration = 1000000000;
		const slotCount = 5;
		const keep = 5;
		let db = null;
		let releaseLock = null;
		let initializing = null;
		let closed = false;
		let cancelPicker = null;
	
		function openDatabase() {
			return new Promise((resolve, reject) => {
				const request = globalThis.indexedDB.open(databaseName, 1);
				let blocked = false;
				request.onupgradeneeded = () => request.result.createObjectStore(storeName);
				request.onblocked = () => {
					blocked = true;
					reject(new Error("Another tab is blocking local storage setup."));
				};
				request.onerror = () => reject(request.error);
				request.onsuccess = () => {
					const opened = request.result;
					if (closed || blocked) {
						opened.close();
						reject(new Error("Local storage was closed."));
						return;
					}
					opened.onversionchange = close;
					resolve(opened);
				};
			});
		}
	
		function takeWriterLock() {
			if (!navigator.locks || !globalThis.isSecureContext) return Promise.resolve(false);
			return new Promise((resolve, reject) => {
				navigator.locks.request(lockName, {mode: "exclusive", ifAvailable: true}, lock => {
					if (!lock || closed) {
						resolve(false);
						return;
					}
					return new Promise(release => {
						releaseLock = release;
						resolve(true);
					});
				}).catch(reject);
			});
		}
	
		function writeTransaction() {
			try {
				return db.transaction(storeName, "readwrite", {durability: "strict"});
			} catch (error) {
				if (!(error instanceof TypeError)) throw error;
				return db.transaction(storeName, "readwrite");
			}
		}
	
		function probeWriter() {
			return new Promise((resolve, reject) => {
				const tx = writeTransaction();
				const marker = "checkpoint storage probe";
				const store = tx.objectStore(storeName);
				tx.oncomplete = resolve;
				tx.onabort = () => reject(tx.error || new Error("Local storage write check failed."));
				store.put(marker, "probe");
				const readBack = store.get("probe");
				readBack.onsuccess = () => {
					if (readBack.result !== marker) {
						tx.abort();
						return;
					}
					store.delete("probe");
				};
			});
		}
	
		function initialize() {
			if (closed) throw new Error("Local storage was closed.");
			if (initializing) return initializing;
			initializing = (async () => {
				if (!globalThis.indexedDB) throw new Error("This browser disabled IndexedDB storage.");
				db = await openDatabase();
				const writable = await takeWriterLock();
				if (closed) throw new Error("Local storage was closed.");
				let persisted = false;
				try {
					persisted = Boolean(await navigator.storage?.persisted?.());
				} catch (_) {
					// Storage status is advisory and can be denied separately.
				}
				const readOnlyReason = !navigator.locks || !globalThis.isSecureContext
					? "This browser cannot guard concurrent saves on this page."
					: "Another tab has permission to write these saves.";
				if (!writable) return {ok: true, writable: false, persisted, error: readOnlyReason};
				try {
					await probeWriter();
				} catch (_) {
					releaseLock?.();
					releaseLock = null;
					return {ok: true, writable: false, persisted, error: "This browser refused a verified storage write."};
				}
				return {ok: true, writable: true, persisted};
			})();
			return initializing;
		}
	
		function normalizedSlot(row) {
			if (row === undefined) return {generation: 0, checkpoints: []};
			if (!row || !Number.isInteger(row.generation) || row.generation < 1 ||
				row.generation > maxGeneration || !Array.isArray(row.checkpoints) ||
				row.checkpoints.length < 1 || row.checkpoints.length > keep) {
				throw new Error("This slot's storage record is damaged.");
			}
			return row;
		}
	
		function readSlot(slot) {
			return new Promise((resolve, reject) => {
				if (!db) throw new Error("Local storage is unavailable.");
				const tx = db.transaction(storeName, "readonly");
				const request = tx.objectStore(storeName).get(slot);
				tx.onabort = () => reject(tx.error || new Error("The slot could not be read."));
				tx.oncomplete = () => {
					try {
						const row = normalizedSlot(request.result);
						const checkpoints = row.checkpoints.map(record => {
							if (!record || !Number.isInteger(record.generation) ||
								record.generation < 1 || record.generation > row.generation ||
								typeof record.text !== "string" || record.text.length > maxBytes) return null;
							return {generation: record.generation, text: record.text};
						});
						resolve({ok: true, generation: row.generation, checkpoints});
					} catch (error) {
						reject(error);
					}
				};
			});
		}
	
		function writeSlot(slot, packet) {
			return new Promise((resolve, reject) => {
				if (!db || !releaseLock || closed) throw new Error("This tab cannot write local saves.");
				const tx = writeTransaction();
				const store = tx.objectStore(storeName);
				const request = store.get(slot);
				let reason;
				const fail = message => {
					reason = new Error(message);
					tx.abort();
				};
				tx.onabort = () => reject(reason || tx.error || new Error("The checkpoint transaction was interrupted."));
				tx.oncomplete = () => resolve({ok: true, generation: packet.generation});
				request.onsuccess = () => {
					try {
						const current = normalizedSlot(request.result);
						if (packet.generation !== current.generation + 1 || packet.generation > maxGeneration) {
							fail("The slot changed while preparing the checkpoint. Try again.");
							return;
						}
						const candidate = {generation: packet.generation, text: packet.text};
						// Keep the verified candidates selected by the GDScript validator.
						// A failed promotion does not change the existing record.
						const surviving = current.checkpoints.filter(old => old && packet.keep.includes(old.generation));
						const row = {generation: packet.generation, checkpoints: [candidate, ...surviving].slice(0, keep)};
						store.put(row, slot);
						const readBack = store.get(slot);
						readBack.onsuccess = () => {
							const stored = readBack.result;
							if (!stored || stored.generation !== row.generation ||
								JSON.stringify(stored.checkpoints) !== JSON.stringify(row.checkpoints)) {
								fail("The stored checkpoint did not match the proposed save.");
							}
						};
					} catch (error) {
						fail(error.message || "The checkpoint could not be prepared.");
					}
				};
			});
		}
	
		function pickFile() {
			return new Promise(resolve => {
				const dialog = document.createElement("dialog");
				const form = document.createElement("div");
				const heading = document.createElement("h2");
				heading.textContent = "Import a Life on a Margin save";
				heading.id = "life-on-a-margin-file-picker-title";
				dialog.setAttribute("aria-labelledby", heading.id);
				const input = document.createElement("input");
				input.type = "file";
				input.accept = ".json,application/json";
				input.setAttribute("aria-label", "Save file");
				const cancel = document.createElement("button");
				cancel.type = "button";
				cancel.textContent = "Cancel";
				let finished = false;
				function finish(result) {
					if (finished) return;
					finished = true;
					cancelPicker = null;
					dialog.close();
					dialog.remove();
					resolve(result);
				}
				const cancelled = () => finish({ok: false, cancelled: true, error: "No file selected."});
				cancelPicker = cancelled;
				cancel.onclick = cancelled;
				dialog.addEventListener("cancel", event => {
					event.preventDefault();
					cancelled();
				});
				input.onchange = async () => {
					const file = input.files?.[0];
					if (!file) return;
					if (file.size > maxBytes) {
						finish({ok: false, error: "The save exceeds the portable file size limit."});
						return;
					}
					try {
						finish({ok: true, filename: file.name, text: await file.text()});
					} catch (_) {
						finish({ok: false, error: "The selected file could not be read."});
					}
				};
				// Dressed like the game's own dialogs: navy panel, warm heading, rounded buttons.
				const look = document.createElement("style");
				look.textContent = `
					#life-on-a-margin-file-picker { background: #0d1424; color: #dfe6ee; border: 2px solid #2f5d9b;
						border-radius: 14px; padding: 22px 24px; max-width: min(420px, calc(100vw - 32px));
						font: 15px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; box-shadow: 0 12px 40px #000a; }
					#life-on-a-margin-file-picker::backdrop { background: #03060dcc; }
					#life-on-a-margin-file-picker h2 { margin: 0 0 6px; font-size: 20px; color: #fff3db; font-weight: 600; }
					#life-on-a-margin-file-picker p { margin: 0 0 16px; color: #9fb0c2; font-size: 14px; }
					#life-on-a-margin-file-picker input { display: block; width: 100%; margin: 0 0 16px; color: #c8d2da; }
					#life-on-a-margin-file-picker input::file-selector-button, #life-on-a-margin-file-picker button {
						background: #1b2a44; color: #f8e6c3; border: 1px solid #4a6ea8; border-radius: 8px;
						padding: 10px 16px; font: inherit; cursor: pointer; margin-right: 12px; min-height: 44px; }
					#life-on-a-margin-file-picker button:hover, #life-on-a-margin-file-picker input::file-selector-button:hover {
						background: #243a5e; }
				`;
				dialog.id = "life-on-a-margin-file-picker";
				const note = document.createElement("p");
				note.textContent = "Pick a .json save you exported from this game. It loads into the empty slot you chose.";
				form.append(look, heading, note, input, cancel);
				dialog.append(form);
				document.body.append(dialog);
				if (typeof dialog.showModal !== "function") {
					cancelPicker = null;
					dialog.remove();
					resolve({ok: false, error: "This browser does not support the in-game file picker."});
					return;
				}
				dialog.showModal();
			});
		}
	
		function close() {
			closed = true;
			cancelPicker?.();
			db?.close();
			db = null;
			releaseLock?.();
			releaseLock = null;
		}
	
		function message(error) {
			if (error?.name === "QuotaExceededError") return "The browser does not have enough storage for this save.";
			if (error?.name === "SecurityError") return "Browser permissions prevent access to local saves.";
			return error?.message || "Browser storage could not complete the request.";
		}
	
		return {
			close,
			request(operation, slot, packetText, callback) {
				Promise.resolve().then(() => {
					// The engine bridge may deliver a Godot integer as a BigInt.
					const slotNumber = Number(slot);
					if ((operation === "read" || operation === "write") &&
						(!Number.isInteger(slotNumber) || slotNumber < 1 || slotNumber > slotCount)) {
						throw new Error("Choose a valid save slot.");
					}
					switch (operation) {
						case "init": return initialize();
						case "read": return readSlot(slotNumber);
						case "write": return writeSlot(slotNumber, JSON.parse(packetText));
						case "file": return pickFile();
						default: throw new Error("Unsupported browser storage operation.");
					}
				}).then(
					value => callback(JSON.stringify(value)),
					error => callback(JSON.stringify({ok: false, error: message(error)}))
				);
			}
		};
	},
});

// Keyboard focus at startup. The export no longer focuses the game canvas itself, because a game frame on another
// site (such as itch.io) is not allowed to take focus before the player clicks, and the browser logs that as an error.
// On our own page, or in a frame from the same site, focus the canvas as the engine used to, so keys work at once.
// In a frame from another site, the player's first click focuses it.
(() => {
	let framedElsewhere = false;
	try {
		framedElsewhere = globalThis.top !== globalThis.self && globalThis.frameElement === null;
	} catch (_) {
		framedElsewhere = true;
	}
	if (framedElsewhere || typeof document === "undefined") {
		return;
	}
	const focusCanvas = () => {
		const canvas = document.getElementById("canvas");
		if (!canvas) {
			return;
		}
		// The engine makes the canvas focusable only later, during start up; a canvas without tabindex ignores focus().
		if (!canvas.hasAttribute("tabindex")) {
			canvas.tabIndex = 0;
		}
		canvas.focus();
	};
	if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", focusCanvas, {once: true});
	} else {
		focusCanvas();
	}
})();
