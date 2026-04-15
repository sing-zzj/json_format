# JSON Format Viewer

本地 JSON 查看与轻量编辑工具。

使用 Python 标准库启动本地 HTTP 服务，前端基于原生 HTML、CSS、JavaScript 实现，无需安装第三方依赖，也不需要构建流程。适合快速查看、导航、校验、编辑和导出大型 JSON 文件。

## Features

- Upload local `.json` files
- Paste raw JSON text and parse it directly
- Render JSON as a collapsible tree
- Auto-collapse deep nodes and large arrays
- Incrementally render large arrays to reduce UI pressure
- Pick any array as a navigation source
- Build sidebar navigation from string fields inside array items
- Filter navigation items by exact field value
- Right-click to edit or delete a node
- Export the current edited JSON

## Screens at a Glance

- `viewer.py`: local HTTP server entry point
- `web/index.html`: page structure
- `web/styles.css`: page styles
- `web/app.js`: core frontend logic
- `files/`: sample JSON files for local testing

## Project Structure

```text
json_format/
├─ viewer.py
├─ README.md
├─ .gitignore
├─ files/
└─ web/
   ├─ index.html
   ├─ styles.css
   └─ app.js
```

## How It Works

### Backend

`viewer.py` provides two things:

- static files under `web/`
- `POST /api/parse` for JSON validation and parsing

The backend is intentionally small. It only serves the page and parses JSON text submitted by the browser.

### Frontend

`web/app.js` handles almost all product behavior:

- global state management
- tree rendering
- collapse and expand behavior
- array metadata scanning
- sidebar navigation
- node highlighting and scrolling
- right-click editing, deletion, and download

## Run Locally

### Requirements

- Python 3

### Start

```bash
python viewer.py
```

Open:

```text
http://127.0.0.1:8000
```

## Usage

### Load JSON

You can load data in two ways:

- upload a local JSON file
- paste JSON text and click `Load JSON`

### Browse the Tree

After parsing succeeds, the right panel shows the JSON tree.

- click to expand or collapse nodes
- large arrays are not rendered all at once
- use `Expand All` or `Collapse` when needed

### Use Array Navigation

If the JSON contains arrays, you can mark one array as the navigation source.

Then the sidebar can:

- show the selected array path
- list string fields available for navigation
- build clickable navigation items
- jump to and highlight the matching node

### Edit or Delete

Right-click any node to:

- edit value
- delete node
- download current JSON

Supported edit types:

- `string`
- `number`
- `boolean`
- `null`
- `object`
- `array`

## Sample Data

The `files/` directory contains example JSON files for testing:

- `example.com__root.json`
- `huaibei.json`
- `jkq.json`

These files are optional and are not required to run the app.

## Strengths

- no external dependencies
- no frontend build step
- quick local startup
- practical for manual inspection of large JSON files
- basic performance handling for large arrays

## Current Limitations

- edits only exist in browser memory until you download the result
- no full-text search or JSONPath-style query support
- no automated tests
- no packaging or deployment setup
- frontend logic is concentrated in one JavaScript file
- some source files appear to have text encoding issues in Chinese copy

## Suggested Next Steps

- add screenshots to the README
- add a `LICENSE` file such as `MIT`
- add search support
- support node creation in addition to edit/delete
- split frontend logic into smaller modules
- add tests for parser and UI behavior

## License

No explicit license file is included yet.

If you plan to publish this repository on GitHub, adding a `LICENSE` file is recommended.
