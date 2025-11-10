# n8n-miku-telegram-chatbot

This project is a Telegram chatbot powered by n8n. It acts as a personal assistant with the persona of Hatsune Miku, designed to serve a single, designated "master" user.

## Features

- **Hatsune Miku Persona**: The chatbot responds with the personality of Hatsune Miku.
- **Master-Only Access**: The bot is configured to only respond to requests from a specific Telegram username (the "master"). It will politely decline requests from any other user.
- **Google Workspace Integration**: The bot can interact with various Google services:
    - Google Docs (create, get, update)
    - Google Sheets (create spreadsheet, create sheet, get rows, append rows, update rows, delete rows, clear sheet)
    - Gmail (send messages)
    - Google Calendar (create events)
    - Google Drive (search for files and folders)
- **Calculator**: The bot can perform calculations.
- **Contact Management**: The bot can be asked to find and update contacts.
- **Message Sanitization and Formatting**: A custom n8n Function node script (`sanitizer.js`) is included to:
    - Sanitize output for safe display in Telegram (HTML escaping).
    - Format Markdown-like syntax (bold, headings, lists) into Telegram-friendly HTML.
    - Automatically split long messages into multiple, numbered chunks to stay within Telegram's message length limits.

## How It Works

The core of the chatbot is an n8n workflow. The `Prompt.txt` file contains the detailed instructions and persona for the AI model. The `sanitizer.js` script is used in an n8n Function node to process the AI's output before sending it to Telegram, ensuring it's well-formatted and safe.

## Setup

1.  **n8n Workflow**: This project is designed to be used with an n8n workflow. You will need to set up a workflow that uses an AI agent or language model, and a Telegram bot.
2.  **Prompt**: Copy the contents of `Prompt.txt` into the "Prompt" or "System Message" field of your AI node in n8n.
    - **Important**: You **must** replace the placeholder `"NAME"` and `"TELEGRAM_USERNAME"` with the master user's actual name and Telegram username.
3.  **Sanitizer**: Copy the contents of `sanitizer.js` into an n8n Function node. This node should be placed between the AI node and the Telegram node that sends the final message. The input to this Function node should be the output of the AI node.
4.  **Telegram Bot**: The sanitizer script is designed to output an array of items, each with a `text` property. Your Telegram node should be configured to handle this by using an expression like `{{$json["text"]}}` in the "Text" field.

## Files

-   `Prompt.txt`: The system prompt for the AI model, defining the Miku persona and its capabilities.
-   `sanitizer.js`: A Node.js script for an n8n Function node to sanitize and format the AI's output for Telegram.
-   `*.png`, `*.jpg`: Screenshots showing the chatbot in action.
