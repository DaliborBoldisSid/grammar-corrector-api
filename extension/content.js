// Global variables
let textHistory = [];
let currentTextElement = null;
let correctionQueue = [];
let processingCorrection = false;
let debugMode = true;

// Debug logging function
function debugLog(message) {
	if (debugMode) {
		console.log(`[Grammar Corrector] ${message}`);
	}
}

// Initialization message
debugLog("Grammar Corrector extension loaded and running");

// Function to detect editable elements
function isEditableElement(element) {
	if (!element) return false;

	const tagName = element.tagName.toLowerCase();
	return (
		(tagName === "input" &&
			(element.type === "text" ||
				element.type === "search" ||
				element.type === "url" ||
				element.type === "email" ||
				!element.type)) ||
		tagName === "textarea" ||
		element.isContentEditable ||
		element.getAttribute("role") === "textbox" ||
		element.classList.contains("notranslate") || // For Google Translate
		element.getAttribute("contenteditable") === "true"
	);
}

// Function to get text from an element
function getTextFromElement(element) {
	if (!element) return "";

	if (element.isContentEditable || element.getAttribute("contenteditable") === "true") {
		return element.innerText || element.textContent;
	} else {
		return element.value || "";
	}
}

// Function to set text in an element
function setTextInElement(element, text) {
	if (!element) return;

	try {
		if (element.isContentEditable || element.getAttribute("contenteditable") === "true") {
			element.innerText = text;
		} else {
			element.value = text;
			// Trigger input event to ensure any listeners on the element are notified
			element.dispatchEvent(new Event("input", { bubbles: true }));
			element.dispatchEvent(new Event("change", { bubbles: true }));
		}
		debugLog(`Text updated successfully in element`);
	} catch (error) {
		debugLog(`Error setting text: ${error.message}`);
	}
}

// Function to detect sentence boundaries
function splitIntoSentences(text) {
	if (!text) return [];
	// Regex to split by sentence-ending punctuation while keeping the punctuation
	return text.split(/(?<=[.!?])\s+/).filter((sentence) => sentence.trim());
}

// Function to detect new lines
function splitByNewlines(text) {
	if (!text) return [];
	return text.split(/\n/).filter((line) => line.trim());
}

// Function to detect when to trigger grammar correction
function shouldTriggerCorrection(text, previousText) {
	// If there's no previous text or the current text is empty, don't trigger
	if (!previousText || !text || !text.trim()) return false;

	// Check for new lines
	const newLines = splitByNewlines(text);
	const prevNewLines = splitByNewlines(previousText);
	if (newLines.length > prevNewLines.length) {
		debugLog("Triggering correction: New line detected");
		return true;
	}

	// Check for new complete sentences
	const sentences = splitIntoSentences(text);
	const prevSentences = splitIntoSentences(previousText);
	if (sentences.length > prevSentences.length) {
		debugLog("Triggering correction: New sentence detected");
		return true;
	}

	// Check for a period, question mark, or exclamation mark followed by space
	const lastFewChars = text.slice(-2);
	if (/[.!?]\s/.test(lastFewChars) && !/[.!?]\s/.test(previousText.slice(-2))) {
		debugLog("Triggering correction: Punctuation followed by space detected");
		return true;
	}

	return false;
}

// Function to identify what needs correction
function identifyTextToCorrect(currentText, previousText) {
	debugLog(`Identifying text to correct: Current length: ${currentText?.length}, Previous length: ${previousText?.length}`);

	// Check if we have a new line
	const currentLines = splitByNewlines(currentText || "");
	const previousLines = splitByNewlines(previousText || "");

	if (currentLines.length > previousLines.length) {
		// New line was added
		const newLine = currentLines[currentLines.length - 1];
		debugLog(`New line detected: "${newLine}"`);
		return {
			type: "line",
			text: newLine,
		};
	}

	// Check for new sentence
	const currentSentences = splitIntoSentences(currentText || "");
	const previousSentences = splitIntoSentences(previousText || "");

	if (currentSentences.length > previousSentences.length) {
		// New sentence was completed
		const newSentence = currentSentences[currentSentences.length - 1];
		debugLog(`New sentence detected: "${newSentence}"`);
		return {
			type: "sentence",
			text: newSentence,
		};
	}

	// Fallback - check the last completed sentence or line
	if (currentSentences.length > 0) {
		const lastCompletedSentence = currentSentences[currentSentences.length - 1];
		debugLog(`Using last completed sentence: "${lastCompletedSentence}"`);

		return {
			type: "sentence",
			text: lastCompletedSentence,
		};
	}

	// If no sentences, use the current line
	if (currentLines.length > 0) {
		const lastLine = currentLines[currentLines.length - 1];
		debugLog(`Using last line: "${lastLine}"`);
		return {
			type: "line",
			text: lastLine,
		};
	}

	debugLog("No text to correct identified");
	return {
		type: "none",
		text: "",
	};
}

// Function to prepare data for the server
function prepareDataForServer(element) {
	const currentText = getTextFromElement(element);
	const previousText = textHistory[textHistory.length - 1] || "";

	const textToCorrect = identifyTextToCorrect(currentText, previousText);

	// If no text to correct, return null
	if (textToCorrect.type === "none" || !textToCorrect.text.trim()) {
		return null;
	}

	// Get previous sentences for context
	let previousSentences = [];
	if (textToCorrect.type === "sentence") {
		const allSentences = splitIntoSentences(currentText);
		const index = allSentences.indexOf(textToCorrect.text);
		if (index > 0) {
			previousSentences = allSentences.slice(Math.max(0, index - 3), index);
		}
	} else if (textToCorrect.type === "line") {
		const allLines = splitByNewlines(currentText);
		const index = allLines.indexOf(textToCorrect.text);
		if (index > 0) {
			previousSentences = allLines.slice(Math.max(0, index - 3), index);
		}
	}

	// Create a JSON object with the data
	return {
		id: Date.now().toString(),
		fullText: currentText,
		sentenceToCorrect: textToCorrect.text,
		previousSentences: previousSentences,
		type: textToCorrect.type,
		needsCorrection: true,
	};
}

// Function to send data to the server via the background script
function sendToServer(data) {
	// Add to correction queue
	correctionQueue.push(data);
	processQueue();
}

// Function to process the correction queue
function processQueue() {
	if (processingCorrection || correctionQueue.length === 0) return;

	processingCorrection = true;
	const data = correctionQueue.shift();

	debugLog(`Sending data to server: ${JSON.stringify(data)}`);

	chrome.runtime.sendMessage(
		{
			action: "checkGrammar",
			data: data,
		},
		function (response) {
			if (chrome.runtime.lastError) {
				debugLog(`Runtime error: ${chrome.runtime.lastError.message}`);
				processingCorrection = false;
				setTimeout(processQueue, 100);
				return;
			}

			if (response && currentTextElement) {
				debugLog(`Received response: ${JSON.stringify(response)}`);
				applyCorrection(response, data);
			} else {
				debugLog("No valid response received or no text element");
			}

			processingCorrection = false;
			// Process the next item in the queue
			setTimeout(processQueue, 100);
		}
	);
}

// Function to apply the correction to the element
function applyCorrection(response, originalData) {
	if (!currentTextElement) {
		debugLog("No current text element to apply correction to");
		return;
	}

	if (!response.needsCorrection) {
		debugLog("No correction needed");
		return;
	}

	const currentText = getTextFromElement(currentTextElement);
	const textToReplace = originalData.sentenceToCorrect;
	const correctedText = response.correctedText;

	debugLog(`Applying correction: Original="${textToReplace}", Corrected="${correctedText}"`);

	// Only apply correction if the original text still exists in the element
	if (currentText.includes(textToReplace)) {
		// Replace the text with the corrected version
		const newText = currentText.replace(textToReplace, correctedText);
		setTextInElement(currentTextElement, newText);

		// Update the text history with the corrected text
		textHistory.push(newText);
		if (textHistory.length > 10) textHistory.shift();

		debugLog("Correction applied successfully");
	} else {
		debugLog(`Original text "${textToReplace}" no longer found in current text`);
	}
}

// Function to handle input events with debounce
let inputTimeout = null;
function handleInput(event) {
	const element = event.target;

	if (isEditableElement(element)) {
		debugLog(`Input detected in editable element: ${element.tagName}`);
		currentTextElement = element;
		const text = getTextFromElement(element);
		const previousText = textHistory[textHistory.length - 1];

		// Clear any pending timeout
		if (inputTimeout) {
			clearTimeout(inputTimeout);
		}

		// Set a new timeout to detect when typing pauses
		inputTimeout = setTimeout(() => {
			// Check if we should trigger a correction
			if (shouldTriggerCorrection(text, previousText)) {
				const data = prepareDataForServer(element);
				if (data) {
					sendToServer(data);
				}
			}

			// Update the text history
			if (text !== previousText) {
				textHistory.push(text);
				if (textHistory.length > 10) textHistory.shift();
			}
		}, 500); // 500ms debounce
	}
}

// Add a mutation observer to detect dynamically added input fields
const observeDocument = () => {
	const observer = new MutationObserver((mutations) => {
		for (const mutation of mutations) {
			if (mutation.type === "childList") {
				mutation.addedNodes.forEach((node) => {
					if (node.nodeType === 1) {
						// Element node
						if (isEditableElement(node)) {
							debugLog(`New editable element detected via MutationObserver`);
							node.addEventListener("input", handleInput);
						}

						// Check for child editable elements
						const editableChildren = node.querySelectorAll('input, textarea, [contenteditable="true"]');
						editableChildren.forEach((child) => {
							child.addEventListener("input", handleInput);
						});
					}
				});
			}
		}
	});

	observer.observe(document.body, {
		childList: true,
		subtree: true,
	});

	return observer;
};

// Function to add input listeners to all editable elements
function addInputListeners() {
	const editableElements = document.querySelectorAll('input, textarea, [contenteditable="true"]');
	debugLog(`Found ${editableElements.length} editable elements`);

	editableElements.forEach((element) => {
		element.addEventListener("input", handleInput);
	});
}

// Event listener for input events on the document level to catch all inputs
document.addEventListener("input", handleInput, true);

// Add focus event listener to keep track of the current text element
document.addEventListener(
	"focus",
	(event) => {
		const element = event.target;
		if (isEditableElement(element)) {
			debugLog(`Focus detected on editable element: ${element.tagName}`);
			currentTextElement = element;
		}
	},
	true
);

// Initial setup
window.addEventListener("load", function () {
	debugLog("Grammar Corrector extension loaded");
	addInputListeners();
	const observer = observeDocument();

	// Check server status
	chrome.runtime.sendMessage({ action: "checkStatus" }, function (response) {
		if (response && response.status === "running") {
			debugLog(`Server is running. Model: ${response.model}`);
		} else {
			debugLog("Server status check failed or server is not running");
		}
	});
});

// Listen for messages from the background script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
	if (message.action === "serverStatus") {
		debugLog(`Server status update: ${message.status}`);
	}
	return true;
});

// Send initialization message to background script
chrome.runtime.sendMessage({ action: "contentScriptLoaded" }, function (response) {
	if (chrome.runtime.lastError) {
		debugLog(`Error sending initialization: ${chrome.runtime.lastError.message}`);
	} else {
		debugLog("Content script registered with background");
	}
});
