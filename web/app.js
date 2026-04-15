const AUTO_COLLAPSE_DEPTH = 2;
const AUTO_COLLAPSE_ARRAY_SIZE = 30;
const ARRAY_INITIAL_RENDER_COUNT = 50;
const ARRAY_RENDER_STEP = 100;

const state = {
  data: null,
  collapsed: new Set(),
  defaultCollapsed: new Set(),
  selectedArrayPath: "",
  selectedField: "",
  filterValue: "",
  highlightPath: "",
  arrayMeta: new Map(),
  arrayRenderCounts: new Map(),
  loadedFromFileName: "",
  contextPath: "",
  contextRowId: "",
  modalPath: "",
};

const elements = {
  fileInput: document.getElementById("jsonFile"),
  input: document.getElementById("jsonInput"),
  loadButton: document.getElementById("loadJsonButton"),
  clearButton: document.getElementById("clearButton"),
  tree: document.getElementById("jsonTree"),
  fieldSelect: document.getElementById("fieldSelect"),
  filterInput: document.getElementById("filterInput"),
  navList: document.getElementById("navList"),
  arraySummary: document.getElementById("arraySummary"),
  messageBar: document.getElementById("messageBar"),
  expandAllButton: document.getElementById("expandAllButton"),
  collapseAllButton: document.getElementById("collapseAllButton"),
  contextMenu: document.getElementById("contextMenu"),
  contextEdit: document.getElementById("contextEdit"),
  contextDelete: document.getElementById("contextDelete"),
  contextDownload: document.getElementById("contextDownload"),
  modal: document.getElementById("editModal"),
  modalPath: document.getElementById("modalPath"),
  modalType: document.getElementById("modalType"),
  modalValue: document.getElementById("modalValue"),
  modalHint: document.getElementById("modalHint"),
  modalSave: document.getElementById("modalSave"),
  modalCancel: document.getElementById("modalCancel"),
};

function setMessage(text, isError = false) {
  elements.messageBar.textContent = text;
  elements.messageBar.classList.toggle("error", isError);
}

function encodePath(path) {
  return path.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function formatPrimitive(value) {
  if (typeof value === "string") {
    return { text: `"${value}"`, className: "string" };
  }
  if (typeof value === "number") {
    return { text: String(value), className: "number" };
  }
  if (typeof value === "boolean") {
    return { text: String(value), className: "boolean" };
  }
  return { text: "null", className: "null" };
}

function getArrayLabel(value) {
  return `Array(${value.length})`;
}

function getObjectLabel(value) {
  return `Object(${Object.keys(value).length})`;
}

function describeValueType(value) {
  if (Array.isArray(value)) return "array";
  if (value === null) return "null";
  return typeof value === "object" ? "object" : typeof value;
}

function getEditorText(value) {
  const type = describeValueType(value);
  if (type === "string") return value;
  if (type === "number" || type === "boolean") return String(value);
  if (type === "null") return "";
  return JSON.stringify(value, null, 2);
}

function getDraftHint(type) {
  if (type === "string") return "字符串会按原样保存。";
  if (type === "number") return "请输入合法数字，例如 42 或 3.14。";
  if (type === "boolean") return "请输入 true 或 false。";
  if (type === "null") return "null 不需要填写值。";
  if (type === "object") return "请输入合法 JSON 对象，例如 {\"name\": \"demo\"}。";
  if (type === "array") return "请输入合法 JSON 数组，例如 [1, 2, 3]。";
  return "";
}

function getPathParts(path) {
  return path.split("/").slice(1);
}

function getParentPath(path) {
  const parts = path.split("/");
  return parts.slice(0, -1).join("/");
}

function getLastSegment(path) {
  const parts = path.split("/");
  return parts[parts.length - 1];
}

function getValueAtPath(path) {
  if (path === "root") return state.data;
  let current = state.data;
  for (const part of getPathParts(path)) {
    if (Array.isArray(current)) {
      const index = Number(part);
      if (!Number.isInteger(index) || index < 0 || index >= current.length) {
        return undefined;
      }
      current = current[index];
      continue;
    }
    if (!current || typeof current !== "object" || !(part in current)) {
      return undefined;
    }
    current = current[part];
  }
  return current;
}

function pathExists(path) {
  return path === "root" ? state.data !== null : getValueAtPath(path) !== undefined;
}

function resolveExistingPath(path) {
  if (!path) return "";
  let candidate = path;
  while (candidate) {
    if (pathExists(candidate)) {
      return candidate;
    }
    if (candidate === "root") break;
    candidate = getParentPath(candidate);
  }
  return state.data === null ? "" : "root";
}

function getParentInfo(path) {
  if (path === "root") return null;
  const parentPath = getParentPath(path);
  const parentValue = getValueAtPath(parentPath);
  const segment = getLastSegment(path);
  if (Array.isArray(parentValue)) {
    return { parentPath, parentValue, key: Number(segment), kind: "array" };
  }
  return { parentPath, parentValue, key: segment, kind: "object" };
}

async function parseJsonText(text) {
  const response = await fetch("/api/parse", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  const payload = await response.json();
  if (!response.ok || !payload.ok) {
    throw new Error(payload.error || "JSON 解析失败。");
  }
  return payload.data;
}

function ancestorsOf(path) {
  if (!path) return [];
  const parts = path.split("/");
  const result = [];
  for (let index = 1; index < parts.length; index += 1) {
    result.push(parts.slice(0, index + 1).join("/"));
  }
  return result;
}

function collectArrayFields(arrayValue) {
  const fields = new Set();
  arrayValue.forEach((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return;
    Object.entries(item).forEach(([key, value]) => {
      if (typeof value === "string") {
        fields.add(key);
      }
    });
  });
  return Array.from(fields).sort((left, right) => left.localeCompare(right));
}

function scanArrayMeta(value, path = "root") {
  if (!value || typeof value !== "object") return;

  if (Array.isArray(value)) {
    state.arrayMeta.set(path, { path, value, fields: collectArrayFields(value) });
    value.forEach((item, index) => scanArrayMeta(item, `${path}/${index}`));
    return;
  }

  Object.entries(value).forEach(([key, child]) => {
    scanArrayMeta(child, `${path}/${key}`);
  });
}

function buildDefaultCollapsed(value, path = "root", depth = 0) {
  if (!value || typeof value !== "object") return;

  const isArray = Array.isArray(value);
  const shouldCollapse =
    path !== "root" && (depth >= AUTO_COLLAPSE_DEPTH || (isArray && value.length > AUTO_COLLAPSE_ARRAY_SIZE));

  if (shouldCollapse) {
    state.defaultCollapsed.add(path);
  }

  if (isArray) {
    value.forEach((item, index) => buildDefaultCollapsed(item, `${path}/${index}`, depth + 1));
    return;
  }

  Object.entries(value).forEach(([key, child]) => {
    buildDefaultCollapsed(child, `${path}/${key}`, depth + 1);
  });
}

function chooseInitialArrayPath() {
  if (state.arrayMeta.has("root/links")) {
    const meta = state.arrayMeta.get("root/links");
    if (meta.fields.length) return "root/links";
  }

  for (const [path, meta] of state.arrayMeta.entries()) {
    if (meta.fields.length) return path;
  }

  for (const path of state.arrayMeta.keys()) {
    return path;
  }

  return "";
}

function chooseInitialField(path) {
  const meta = state.arrayMeta.get(path);
  if (!meta || !meta.fields.length) return "";
  if (meta.fields.includes("text")) return "text";
  return meta.fields[0];
}

function ensureSelectedArrayStillValid() {
  if (!state.selectedArrayPath || !state.arrayMeta.has(state.selectedArrayPath)) {
    state.selectedArrayPath = chooseInitialArrayPath();
  }

  if (!state.selectedArrayPath) {
    state.selectedField = "";
    return;
  }

  const meta = state.arrayMeta.get(state.selectedArrayPath);
  if (!state.selectedField || !meta.fields.includes(state.selectedField)) {
    state.selectedField = chooseInitialField(state.selectedArrayPath);
  }
}

function setSelectedArray(path) {
  state.selectedArrayPath = path;
  state.selectedField = chooseInitialField(path);
  state.filterValue = "";
  elements.filterInput.value = "";
  renderSidebar();
  renderTree();
}

function getArrayRenderCount(path, length) {
  return Math.min(state.arrayRenderCounts.get(path) || ARRAY_INITIAL_RENDER_COUNT, length);
}

function setArrayRenderCount(path, count) {
  state.arrayRenderCounts.set(path, count);
}

function ensureArrayRenderCountForIndex(arrayPath, index) {
  const meta = state.arrayMeta.get(arrayPath);
  if (!meta) return;
  const nextCount = Math.min(meta.value.length, Math.max(getArrayRenderCount(arrayPath, meta.value.length), index + 1));
  setArrayRenderCount(arrayPath, nextCount);
}

function hideContextMenu() {
  elements.contextMenu.classList.add("hidden");
  if (state.contextRowId) {
    const row = document.getElementById(state.contextRowId);
    row?.classList.remove("context-target");
  }
  state.contextPath = "";
  state.contextRowId = "";
}

function showContextMenu(path, rowId, event) {
  hideContextMenu();
  state.contextPath = path;
  state.contextRowId = rowId;
  const row = document.getElementById(rowId);
  row?.classList.add("context-target");

  elements.contextDelete.disabled = path === "root";
  elements.contextEdit.disabled = state.data === null;
  elements.contextDownload.disabled = state.data === null;

  const menuWidth = 180;
  const menuHeight = 140;
  const left = Math.min(event.clientX, window.innerWidth - menuWidth - 12);
  const top = Math.min(event.clientY, window.innerHeight - menuHeight - 12);
  elements.contextMenu.style.left = `${Math.max(8, left)}px`;
  elements.contextMenu.style.top = `${Math.max(8, top)}px`;
  elements.contextMenu.classList.remove("hidden");
}

function openEditModal(path) {
  const value = getValueAtPath(path);
  if (value === undefined && path !== "root") {
    setMessage("目标节点不存在，无法编辑。", true);
    return;
  }

  state.modalPath = path;
  elements.modalPath.textContent = path;
  elements.modalType.value = describeValueType(value);
  elements.modalValue.value = getEditorText(value);
  elements.modalValue.disabled = elements.modalType.value === "null";
  elements.modalHint.textContent = getDraftHint(elements.modalType.value);
  elements.modal.classList.remove("hidden");
  elements.modal.setAttribute("aria-hidden", "false");
  elements.modalValue.focus();
  hideContextMenu();
}

function closeEditModal() {
  state.modalPath = "";
  elements.modal.classList.add("hidden");
  elements.modal.setAttribute("aria-hidden", "true");
}

function parseEditorValue(type, rawValue) {
  if (type === "string") return rawValue;
  if (type === "number") {
    const parsed = Number(rawValue);
    if (!rawValue.trim() || Number.isNaN(parsed)) {
      throw new Error("数字值无效。");
    }
    return parsed;
  }
  if (type === "boolean") {
    if (rawValue === "true") return true;
    if (rawValue === "false") return false;
    throw new Error("布尔值只能是 true 或 false。");
  }
  if (type === "null") return null;

  let parsed;
  try {
    parsed = JSON.parse(rawValue);
  } catch {
    throw new Error("请输入合法的 JSON 片段。");
  }

  if (type === "object" && (!parsed || typeof parsed !== "object" || Array.isArray(parsed))) {
    throw new Error("当前类型要求输入 JSON 对象。");
  }
  if (type === "array" && !Array.isArray(parsed)) {
    throw new Error("当前类型要求输入 JSON 数组。");
  }
  return parsed;
}

function applyValueAtPath(path, nextValue) {
  if (path === "root") {
    state.data = nextValue;
    return "root";
  }

  const parentInfo = getParentInfo(path);
  if (!parentInfo || !parentInfo.parentValue) {
    throw new Error("父节点不存在，无法保存修改。");
  }

  if (parentInfo.kind === "array") {
    parentInfo.parentValue[parentInfo.key] = nextValue;
  } else {
    parentInfo.parentValue[parentInfo.key] = nextValue;
  }
  return path;
}

function rebuildAfterMutation(nextHighlightPath) {
  state.defaultCollapsed = new Set();
  buildDefaultCollapsed(state.data);
  state.highlightPath = resolveExistingPath(nextHighlightPath);
  render();
  if (state.highlightPath) {
    navigateToPath(state.highlightPath);
  }
}

function saveModalEdit() {
  if (!state.modalPath || state.data === null) return;
  const nextType = elements.modalType.value;
  const nextValue = parseEditorValue(nextType, elements.modalValue.value);
  const nextPath = applyValueAtPath(state.modalPath, nextValue);
  closeEditModal();
  rebuildAfterMutation(nextPath);
  setMessage("修改已自动保存并刷新预览。");
}

function deleteNode(path) {
  if (path === "root") {
    setMessage("根节点不能直接删除。", true);
    return;
  }

  if (!window.confirm("确定删除当前节点吗？")) {
    return;
  }

  const parentInfo = getParentInfo(path);
  if (!parentInfo || !parentInfo.parentValue) {
    setMessage("父节点不存在，无法删除。", true);
    return;
  }

  if (parentInfo.kind === "array") {
    parentInfo.parentValue.splice(parentInfo.key, 1);
  } else {
    delete parentInfo.parentValue[parentInfo.key];
  }

  hideContextMenu();
  closeEditModal();
  rebuildAfterMutation(parentInfo.parentPath || "root");
  setMessage("节点已删除并自动保存。");
}

function downloadCurrentJson() {
  if (state.data === null) return;
  const content = `${JSON.stringify(state.data, null, 2)}\n`;
  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = state.loadedFromFileName || "edited.json";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  hideContextMenu();
  setMessage("已下载当前 JSON 文件。");
}

function buildTreeNode(value, path, keyLabel = "", depth = 0) {
  const wrapper = document.createElement("div");
  wrapper.className = depth === 0 ? "" : "tree-node";

  const row = document.createElement("div");
  row.className = "tree-row";
  row.id = `node-${encodePath(path)}`;
  if (state.highlightPath === path) {
    row.classList.add("highlight");
  }
  row.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    showContextMenu(path, row.id, event);
  });

  const isArray = Array.isArray(value);
  const isObject = value && typeof value === "object" && !isArray;
  const canCollapse = isArray || isObject;
  const collapsed = state.collapsed.has(path);

  if (canCollapse) {
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "toggle";
    toggle.textContent = collapsed ? "+" : "-";
    toggle.addEventListener("click", () => {
      if (state.collapsed.has(path)) {
        state.collapsed.delete(path);
      } else {
        state.collapsed.add(path);
      }
      renderTree();
    });
    row.appendChild(toggle);
  } else {
    const spacer = document.createElement("span");
    spacer.className = "toggle spacer";
    row.appendChild(spacer);
  }

  if (keyLabel) {
    const key = document.createElement("span");
    key.className = "key";
    key.textContent = `${keyLabel}:`;
    row.appendChild(key);
  }

  if (isArray) {
    const type = document.createElement("span");
    type.className = "type";
    type.textContent = getArrayLabel(value);
    row.appendChild(type);

    const selectButton = document.createElement("button");
    selectButton.type = "button";
    selectButton.className = "select-array";
    selectButton.textContent = state.selectedArrayPath === path ? "当前导航数组" : "设为导航数组";
    if (state.selectedArrayPath === path) {
      selectButton.classList.add("active");
    }
    selectButton.addEventListener("click", () => setSelectedArray(path));
    row.appendChild(selectButton);
  } else if (isObject) {
    const type = document.createElement("span");
    type.className = "type";
    type.textContent = getObjectLabel(value);
    row.appendChild(type);
  } else {
    const primitive = formatPrimitive(value);
    const leaf = document.createElement("span");
    leaf.className = primitive.className;
    leaf.textContent = primitive.text;
    row.appendChild(leaf);
  }

  wrapper.appendChild(row);

  if (!canCollapse || collapsed) {
    return wrapper;
  }

  const childContainer = document.createElement("div");
  childContainer.className = "tree-node";

  if (isArray) {
    const renderCount = getArrayRenderCount(path, value.length);
    value.slice(0, renderCount).forEach((item, index) => {
      childContainer.appendChild(buildTreeNode(item, `${path}/${index}`, `[${index}]`, depth + 1));
    });

    if (renderCount < value.length) {
      const loadMoreRow = document.createElement("div");
      loadMoreRow.className = "tree-row";

      const spacer = document.createElement("span");
      spacer.className = "toggle spacer";
      loadMoreRow.appendChild(spacer);

      const info = document.createElement("span");
      info.className = "type";
      info.textContent = `已显示 ${renderCount} / ${value.length} 项`;
      loadMoreRow.appendChild(info);

      const loadMoreButton = document.createElement("button");
      loadMoreButton.type = "button";
      loadMoreButton.className = "select-array";
      loadMoreButton.textContent = `加载更多 (+${Math.min(ARRAY_RENDER_STEP, value.length - renderCount)})`;
      loadMoreButton.addEventListener("click", () => {
        setArrayRenderCount(path, renderCount + ARRAY_RENDER_STEP);
        renderTree();
      });
      loadMoreRow.appendChild(loadMoreButton);
      childContainer.appendChild(loadMoreRow);
    }
  } else {
    Object.entries(value).forEach(([key, child]) => {
      childContainer.appendChild(buildTreeNode(child, `${path}/${key}`, key, depth + 1));
    });
  }

  wrapper.appendChild(childContainer);
  return wrapper;
}

function populateFieldOptions() {
  const meta = state.arrayMeta.get(state.selectedArrayPath);
  elements.fieldSelect.innerHTML = "";

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "请选择字段";
  elements.fieldSelect.appendChild(placeholder);

  const hasMeta = Boolean(meta);
  elements.fieldSelect.disabled = !hasMeta;
  elements.filterInput.disabled = !hasMeta;

  if (!hasMeta) {
    elements.arraySummary.textContent = "先在右侧 JSON 树里点击“设为导航数组”。";
    elements.fieldSelect.value = "";
    return;
  }

  elements.arraySummary.textContent = `当前数组路径: ${meta.path}，共 ${meta.value.length} 项。`;
  meta.fields.forEach((field) => {
    const option = document.createElement("option");
    option.value = field;
    option.textContent = field;
    elements.fieldSelect.appendChild(option);
  });
  elements.fieldSelect.value = state.selectedField || "";
}

function buildNavList() {
  elements.navList.innerHTML = "";
  const meta = state.arrayMeta.get(state.selectedArrayPath);

  if (!meta || !state.selectedField) {
    elements.navList.className = "nav-list empty-state";
    elements.navList.textContent = "请选择数组节点和字符串字段。";
    return;
  }

  const navEntries = meta.value
    .map((item, index) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      const fieldValue = item[state.selectedField];
      if (typeof fieldValue !== "string") return null;
      if (state.filterValue && fieldValue !== state.filterValue) return null;
      return { label: fieldValue, index, path: `${meta.path}/${index}` };
    })
    .filter(Boolean);

  if (!navEntries.length) {
    elements.navList.className = "nav-list empty-state";
    elements.navList.textContent = "没有匹配的导航项。";
    return;
  }

  elements.navList.className = "nav-list";
  const fragment = document.createDocumentFragment();
  navEntries.forEach((entry) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "nav-item";
    button.innerHTML = `<strong title="${entry.label}">${entry.label}</strong><span>#${entry.index}</span>`;
    button.addEventListener("click", () => navigateToPath(entry.path));
    fragment.appendChild(button);
  });
  elements.navList.appendChild(fragment);
}

function renderSidebar() {
  populateFieldOptions();
  buildNavList();
}

function renderTree() {
  elements.tree.innerHTML = "";

  if (state.data === null) {
    elements.tree.className = "json-tree empty-state";
    elements.tree.textContent = "上传或粘贴 JSON 后开始查看。";
    elements.expandAllButton.disabled = true;
    elements.collapseAllButton.disabled = true;
    return;
  }

  elements.tree.className = "json-tree";
  elements.expandAllButton.disabled = false;
  elements.collapseAllButton.disabled = false;
  elements.tree.appendChild(buildTreeNode(state.data, "root", "root", 0));
}

function render() {
  state.arrayMeta = new Map();
  if (state.data !== null) {
    scanArrayMeta(state.data);
    ensureSelectedArrayStillValid();
  }
  renderSidebar();
  renderTree();
}

function initializeTreeState(data) {
  state.data = data;
  state.arrayMeta = new Map();
  state.defaultCollapsed = new Set();
  state.arrayRenderCounts = new Map();
  state.highlightPath = "";
  state.filterValue = "";
  state.contextPath = "";
  state.contextRowId = "";
  state.modalPath = "";
  elements.filterInput.value = "";

  scanArrayMeta(data);
  buildDefaultCollapsed(data);
  state.collapsed = new Set(state.defaultCollapsed);
  state.selectedArrayPath = chooseInitialArrayPath();
  state.selectedField = chooseInitialField(state.selectedArrayPath);
}

function resetViewerState() {
  state.data = null;
  state.arrayMeta = new Map();
  state.defaultCollapsed = new Set();
  state.arrayRenderCounts = new Map();
  state.collapsed = new Set();
  state.selectedArrayPath = "";
  state.selectedField = "";
  state.filterValue = "";
  state.highlightPath = "";
  state.loadedFromFileName = "";
  state.contextPath = "";
  state.contextRowId = "";
  state.modalPath = "";
}

function revealPath(path) {
  ancestorsOf(path).forEach((ancestor) => state.collapsed.delete(ancestor));
  const parts = path.split("/");
  for (let index = 1; index < parts.length; index += 1) {
    const currentPath = parts.slice(0, index).join("/");
    const currentPart = parts[index];
    if (/^\d+$/.test(currentPart)) {
      ensureArrayRenderCountForIndex(currentPath, Number(currentPart));
    }
  }
}

function navigateToPath(path) {
  const existingPath = resolveExistingPath(path);
  if (!existingPath) return;

  revealPath(existingPath);
  state.highlightPath = existingPath;
  renderTree();

  requestAnimationFrame(() => {
    const target = document.getElementById(`node-${encodePath(existingPath)}`);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  });
}

async function loadJsonFromText(text, sourceLabel = "") {
  setMessage("正在解析 JSON...");
  try {
    const data = await parseJsonText(text);
    initializeTreeState(data);
    hideContextMenu();
    closeEditModal();
    render();
    const sourceText = sourceLabel ? `已加载 ${sourceLabel}。` : "JSON 已加载。";
    setMessage(`${sourceText} 右键节点可编辑、删除或下载。`);
  } catch (error) {
    resetViewerState();
    hideContextMenu();
    closeEditModal();
    render();
    setMessage(error.message || "JSON 加载失败。", true);
  }
}

elements.loadButton.addEventListener("click", async () => {
  state.loadedFromFileName = "";
  await loadJsonFromText(elements.input.value, "粘贴内容");
});

elements.clearButton.addEventListener("click", () => {
  elements.input.value = "";
  elements.fileInput.value = "";
  resetViewerState();
  hideContextMenu();
  closeEditModal();
  setMessage("");
  render();
});

elements.fileInput.addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  const text = await file.text();
  state.loadedFromFileName = file.name;
  elements.input.value = "";
  await loadJsonFromText(text, `文件 ${file.name}`);
});

elements.fieldSelect.addEventListener("change", (event) => {
  state.selectedField = event.target.value;
  buildNavList();
});

elements.filterInput.addEventListener("input", (event) => {
  state.filterValue = event.target.value.trim();
  buildNavList();
});

elements.expandAllButton.addEventListener("click", () => {
  state.collapsed.clear();
  for (const [path, meta] of state.arrayMeta.entries()) {
    setArrayRenderCount(path, meta.value.length);
  }
  renderTree();
});

elements.collapseAllButton.addEventListener("click", () => {
  state.collapsed = new Set(state.defaultCollapsed);
  state.arrayRenderCounts = new Map();
  renderTree();
});

elements.contextEdit.addEventListener("click", () => {
  if (state.contextPath) {
    openEditModal(state.contextPath);
  }
});

elements.contextDelete.addEventListener("click", () => {
  if (state.contextPath) {
    deleteNode(state.contextPath);
  }
});

elements.contextDownload.addEventListener("click", () => {
  downloadCurrentJson();
});

elements.modalType.addEventListener("change", (event) => {
  const type = event.target.value;
  elements.modalHint.textContent = getDraftHint(type);
  elements.modalValue.disabled = type === "null";
  if (type === "null") {
    elements.modalValue.value = "";
  }
});

elements.modalSave.addEventListener("click", () => {
  try {
    saveModalEdit();
  } catch (error) {
    setMessage(error.message || "保存修改失败。", true);
  }
});

elements.modalCancel.addEventListener("click", () => {
  closeEditModal();
});

document.addEventListener("click", (event) => {
  if (!elements.contextMenu.contains(event.target)) {
    hideContextMenu();
  }
  if (event.target instanceof HTMLElement && event.target.dataset.closeModal === "true") {
    closeEditModal();
  }
});

document.addEventListener("contextmenu", (event) => {
  if (!elements.tree.contains(event.target)) {
    hideContextMenu();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    hideContextMenu();
    closeEditModal();
  }
});

render();
