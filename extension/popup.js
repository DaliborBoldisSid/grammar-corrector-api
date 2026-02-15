// Debug mode tracking
let debugMode = false;

// DOM elements
const statusContainer = document.getElementById("statusContainer");
const modelName = document.getElementById("modelName");
const serverStatus = document.getElementById("serverStatus");
const checkStatusButton = document.getElementById("checkStatus");
const toggleDebugButton = document.getElementById("toggleDebug");

// Check server status when popup opens
function checkServerStatus() {
	statusContainer.textContent = "Checking server status...";
	statusContainer.className = "status";

	chrome.runtime.sendMessage({ action: "checkStatus" }, function (response) {
		if (chrome.runtime.lastError) {
			console.error(`Error: ${chrome.runtime.lastError.message}`);
			updateStatus(false, { error: chrome.runtime.lastError.message });
			return;
		}

		if (response && response.status === "running") {
			updateStatus(true, response);
		} else {
			updateStatus(false, response || { error: "Unknown error" });
		}
	});
}

// Update the UI based on server status
function updateStatus(isConnected, data) {
	if (isConnected) {
		statusContainer.textContent = "Server Connected";
		statusContainer.className = "status connected";

		if (data.model) {
			modelName.textContent = data.model;
		} else {
			modelName.textContent = "Unknown";
		}

		serverStatus.textContent = "Running";
	} else {
		statusContainer.textContent = "Server Disconnected";
		statusContainer.className = "status disconnected";

		modelName.textContent = "N/A";
		serverStatus.textContent = "Offline";

		if (data && data.error) {
			console.error(`Server error: ${data.error}`);
		}
	}
}

// Toggle debug mode
function toggleDebugMode() {
	debugMode = !debugMode;

	// Store the debug mode setting
	chrome.storage.local.set({ debugMode: debugMode }, function () {
		updateDebugButton();

		// Communicate to content scripts
		chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
			if (tabs[0]) {
				chrome.tabs
					.sendMessage(tabs[0].id, {
						action: "setDebugMode",
						debugMode: debugMode,
					})
					.catch((error) => {
						console.error(`Error sending debug mode: ${error}`);
					});
			}
		});
	});
}

// Update the debug button text
function updateDebugButton() {
	toggleDebugButton.textContent = debugMode ? "Disable Debug" : "Enable Debug";
}

// Load the current debug mode
function loadDebugMode() {
	chrome.storage.local.get("debugMode", function (result) {
		if (chrome.runtime.lastError) {
			console.error(`Error: ${chrome.runtime.lastError.message}`);
			return;
		}

		debugMode = result.debugMode || false;
		updateDebugButton();
	});
}

// Event listeners
checkStatusButton.addEventListener("click", checkServerStatus);
toggleDebugButton.addEventListener("click", toggleDebugMode);

// Initialize
document.addEventListener("DOMContentLoaded", function () {
	loadDebugMode();
	checkServerStatus();
});
