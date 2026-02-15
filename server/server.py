from flask import Flask, request, jsonify
from flask_cors import CORS
import ollama
import json
import logging

# Set up logging
logging.basicConfig(level=logging.INFO,
                    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

app = Flask(__name__)
CORS(app)  # Enable CORS for all routes

MODEL_NAME = "deepseek-r1:14b"


def create_grammar_correction_prompt(data):
    """Create a detailed prompt for the grammar correction task optimized for deepseek-r1:7b"""

    previous_sentences = "\n".join(data.get("previousSentences", []))
    sentence_to_correct = data.get("sentenceToCorrect", "")

    prompt = f"""# Grammar Correction Task

## Previous Context (for reference only)
{previous_sentences}

## Text to Correct
{sentence_to_correct}

## Instructions
You are a professional grammar and language correction assistant. Your task is to correct grammar, spelling, punctuation, and syntactic errors in the "Text to Correct" section without changing its meaning.

Guidelines:
- Only fix grammatical, spelling, punctuation, and syntax errors
- Preserve original meaning, style, terminology, and tone
- Do not add new information or change the content
- Leave the text unchanged if no corrections are needed
- Do not correct the "Previous Context" section

## Output Format
Return only a valid JSON object with these exact fields:
```json
{{
  "correctedText": "The corrected version of the text",
  "needsCorrection": true/false,
  "originalText": "{sentence_to_correct}"
}}
```

If no corrections are needed, set "needsCorrection" to false and make "correctedText" identical to "originalText".
"""

    return prompt


@app.route('/correct', methods=['POST'])
def correct_grammar():
    """Endpoint to correct grammar"""
    try:
        data = request.json

        if not data or 'sentenceToCorrect' not in data:
            return jsonify({"error": "Invalid data format"}), 400

        # Don't process empty text
        if not data['sentenceToCorrect'].strip():
            return jsonify({
                "correctedText": data['sentenceToCorrect'],
                "needsCorrection": False,
                "originalText": data['sentenceToCorrect']
            })

        logger.info(f"Processing text: '{data['sentenceToCorrect']}'")
        prompt = create_grammar_correction_prompt(data)

        try:
            # Send the prompt to Ollama
            logger.info(f"Sending prompt to {MODEL_NAME}")
            response = ollama.generate(model=MODEL_NAME, prompt=prompt)

            # Extract the response text
            response_text = response['response']
            logger.info(f"Got response from model: '{response_text[:100]}...'")

            # Try to parse the response as JSON
            try:
                # Find JSON in the response (the model might include other text)
                json_start = response_text.find('{')
                json_end = response_text.rfind('}') + 1
                if json_start >= 0 and json_end > json_start:
                    json_str = response_text[json_start:json_end]
                    corrected_data = json.loads(json_str)
                    logger.info(f"Successfully parsed JSON response")
                    return jsonify(corrected_data)
                else:
                    raise json.JSONDecodeError(
                        "No JSON found", response_text, 0)

            except json.JSONDecodeError as json_err:
                logger.warning(
                    f"Failed to parse JSON: {json_err}. Attempting to extract text directly.")
                # If the model didn't return valid JSON, try to extract the corrected text
                original_text = data.get("sentenceToCorrect", "")

                # Clean up the response - remove any markdown, code blocks, etc.
                clean_response = response_text.strip()
                if "```json" in clean_response and "```" in clean_response:
                    # Extract from code block
                    start = clean_response.find("```json") + 7
                    end = clean_response.rfind("```")
                    if start > 7 and end > start:
                        clean_response = clean_response[start:end].strip()
                        try:
                            json_data = json.loads(clean_response)
                            return jsonify(json_data)
                        except:
                            pass

                # Check if the response is different from the original
                needs_correction = clean_response != original_text

                return jsonify({
                    "correctedText": clean_response,
                    "needsCorrection": needs_correction,
                    "originalText": original_text
                })

        except Exception as e:
            logger.error(f"Error with Ollama: {e}")
            return jsonify({
                "correctedText": data.get("sentenceToCorrect", ""),
                "needsCorrection": False,
                "originalText": data.get("sentenceToCorrect", ""),
                "error": str(e)
            }), 200  # Return 200 to not break the extension flow, but include error info

    except Exception as e:
        logger.error(f"Server error: {e}")
        return jsonify({"error": str(e)}), 500


@app.route('/status', methods=['GET'])
def status():
    """Endpoint to check if server is running"""
    try:
        # Check if Ollama is available
        models = ollama.list()
        model_exists = any(
            model['name'] == MODEL_NAME for model in models['models'])

        return jsonify({
            "status": "running",
            "model": MODEL_NAME,
            "model_available": model_exists
        })
    except Exception as e:
        return jsonify({
            "status": "running",
            "error": str(e)
        })


if __name__ == '__main__':
    # Make sure Ollama is running and the model is downloaded
    try:
        logger.info(f"Checking for model {MODEL_NAME}")
        models = ollama.list()
        model_exists = any(
            model['name'] == MODEL_NAME for model in models['models'])
        if not model_exists:
            logger.info(f"Model {MODEL_NAME} not found. Pulling the model...")
            ollama.pull(MODEL_NAME)
            logger.info(f"Model {MODEL_NAME} pulled successfully.")
        else:
            logger.info(f"Model {MODEL_NAME} is available.")
    except Exception as e:
        logger.error(f"Error checking/pulling model: {e}")
        logger.error(
            "Make sure Ollama is running. Follow instructions at https://ollama.com/download")

    logger.info("Starting Flask server on http://localhost:5000")
    app.run(debug=True, host='0.0.0.0', port=5000)
