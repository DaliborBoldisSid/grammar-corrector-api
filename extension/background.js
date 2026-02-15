// Debug mode
const debugMode = true;

// Debug logging function
function debugLog(message) {
	if (debugMode) {
		console.log(`[Grammar Corrector BG] ${message}`);
	}
}

// Server URL
const SERVER_URL = "http://localhost:5000";

// Background script to handle communication with the server
chrome.runtime.onMessage.addListener(function (request, sender, sendResponse) {
	// Log the incoming message
	debugLog(`Received message: ${JSON.stringify(request.action)}`);

	if (request.action === "contentScriptLoaded") {
		debugLog("Content script loaded notification received");
		// Check server status
		fetch(`${SERVER_URL}/status`)
			.then((response) => {
				if (!response.ok) {
					throw new Error(`Server responded with status ${response.status}`);
				}
				return response.json();
			})
			.then((data) => {
				debugLog(`Server status: ${JSON.stringify(data)}`);
				try {
					chrome.tabs
						.sendMessage(sender.tab.id, {
							action: "serverStatus",
							status: "running",
							data: data,
						})
						.catch((error) => {
							debugLog(`Error sending server status to content script: ${error}`);
						});
				} catch (error) {
					debugLog(`Error sending message to tab: ${error}`);
				}
			})
			.catch((error) => {
				debugLog(`Error checking server status: ${error}`);
				try {
					chrome.tabs
						.sendMessage(sender.tab.id, {
							action: "serverStatus",
							status: "error",
							error: error.toString(),
						})
						.catch((sendError) => {
							debugLog(`Error sending error status to content script: ${sendError}`);
						});
				} catch (sendError) {
					debugLog(`Error sending error message to tab: ${sendError}`);
				}
			});

		sendResponse({ status: "acknowledged" });
		return true;
	}

	if (request.action === "checkStatus") {
		debugLog("Status check requested");

		fetch(`${SERVER_URL}/status`)
			.then((response) => {
				if (!response.ok) {
					throw new Error(`Server responded with status ${response.status}`);
				}
				return response.json();
			})
			.then((data) => {
				debugLog(`Server status: ${JSON.stringify(data)}`);
				sendResponse(data);
			})
			.catch((error) => {
				debugLog(`Error checking server status: ${error}`);
				sendResponse({
					status: "error",
					error: error.toString(),
				});
			});

		return true;
	}

	if (request.action === "checkGrammar") {
		debugLog(`Grammar check requested for: "${request.data.sentenceToCorrect}"`);

		// Send the data to the Python server
		fetch(`${SERVER_URL}/correct`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify(request.data),
		})
			.then((response) => {
				if (!response.ok) {
					throw new Error(`Server responded with status ${response.status}`);
				}
				return response.json();
			})
			.then((data) => {
				debugLog(`Received correction: ${JSON.stringify(data)}`);
				sendResponse(data);
			})
			.catch((error) => {
				debugLog(`Error: ${error}`);
				sendResponse({
					error: "Failed to get correction",
					correctedText: request.data.sentenceToCorrect,
					needsCorrection: false,
					originalText: request.data.sentenceToCorrect,
				});
			});

		// Return true to indicate that we will send a response asynchronously
		return true;
	}
});

// Extension installation/update handling
chrome.runtime.onInstalled.addListener((details) => {
	if (details.reason === "install") {
		debugLog("Extension installed");
		checkServerAvailability();
	} else if (details.reason === "update") {
		debugLog(`Extension updated from ${details.previousVersion}`);
		checkServerAvailability();
	}
});

// Check if the server is available
function checkServerAvailability() {
	fetch(`${SERVER_URL}/status`)
		.then((response) => {
			if (!response.ok) {
				throw new Error(`Server responded with status ${response.status}`);
			}
			return response.json();
		})
		.then((data) => {
			debugLog(`Server is available. Status: ${JSON.stringify(data)}`);
		})
		.catch((error) => {
			debugLog(`Server is not available: ${error}`);
		});
}

// Log that the background script has loaded
debugLog("Background script loaded");
