# Grammar Corrector API

Flask-based REST API for grammar correction using local LLM (Ollama).

## Overview

Simple but effective grammar correction service that wraps a local Ollama model (DeepSeek-R1:14b) in a REST API. Designed for frontend integration with CORS support.

## Features

- Grammar correction via POST endpoint
- Context-aware corrections
- JSON API interface
- CORS enabled for browser integration
- Request logging
- Local LLM processing (no external API calls)

## Tech Stack

- **Flask** - Web framework
- **flask_cors** - Cross-origin support
- **ollama** - Local LLM client
- **DeepSeek-R1:14b** - Language model

## API Endpoints

### POST /correct
Corrects grammar in provided text.

**Request:**
```json
{
  "sentence": "Text to correct",
  "context": "Optional context"
}
```

**Response:**
```json
{
  "corrected": "Corrected text"
}
```

## Usage

```bash
# Start server (default port 5000)
python server/app.py

# Send correction request
curl -X POST http://localhost:5000/correct \
  -H "Content-Type: application/json" \
  -d '{"sentence": "She dont like apples", "context": ""}'
```

## Requirements

- Python 3.8+
- Ollama installed locally
- DeepSeek-R1:14b model pulled (`ollama pull deepseek-r1:14b`)
- Flask dependencies

## Architecture

- Simple Flask REST API
- Synchronous request processing
- Local LLM inference (no cloud dependency)
- Stateless design for easy scaling
