# pi-foldtool

一个 [Pi](https://pi.dev) 扩展包：在 Agent 执行过程中**不展开**工具调用细节与思考过程，在回复完成后把所有中间步骤**折叠**起来，只保留最终给你的结论。

## 效果

- **执行过程中**：不刷屏展开 `read` / `bash` / `edit` / `write` / MCP / 自定义工具的入参和输出；底部工作栏以单行实时展示当前进度（例如 `bash npm test · 4 done (read ×3, edit ×1)`）。
- **完成后**：只保留模型最终结论 + 一行极简折叠摘要：
  ```text
  ▸ 12 tools folded (read ×5, bash ×4, edit ×3) · 8.4s  (ctrl+o to expand)
  ```
- **随时展开**：按 Pi 原生快捷键 `Ctrl+O` 即可展开查看所有工具调用详情和摘要明细，再按一次重新折叠。
- **思考块零空行隐藏**：配合 Pi 原生 `Ctrl+T`（隐藏思考块），自动将隐藏标签置空，做到 0 行无空白残留。
- **失败同样折叠**：默认不把中间试错的工具报错留在行内（AI 会在结论里说明真正的问题；按 `Ctrl+O` 可随时展开查看，或用 `/fold-errors` 开启行内报错提示）。

## 安装与使用

### 方式 1：本地安装到全局 Pi（推荐）

```bash
pi install /Users/muxinzhe/code/pi-foldtool
```

### 方式 2：单次试用

```bash
pi -e /Users/muxinzhe/code/pi-foldtool
```

### 启动参数

```bash
pi --fold hidden    # 默认：完全折叠中间工具调用（0 行）+ 完成后显示一行摘要
pi --fold compact   # 紧凑模式：每个工具调用仅显示 1 行（无输出正文）
pi --fold off       # 关闭：恢复 Pi 原生渲染
```

## 命令与快捷键

| 操作 | 说明 |
|---|---|
| `/fold` | 在 `hidden` → `compact` → `off` 之间循环切换 |
| `/fold hidden \| compact \| off` | 直接切换到指定模式 |
| `/fold-thinking` | 开关隐藏思考块标签置空（需配合 Pi 原生 `Ctrl+T` 隐藏思考块） |
| `/fold-errors` | 开关折叠模式下是否内联显示失败工具的 1 行错误（默认关闭） |
| `/fold-summary` | 开关完成后是否追加 1 行折叠摘要卡片 |
| `Ctrl+Shift+F` | 快速开关折叠模式（`hidden` ↔ `off`） |
| `Ctrl+O` | Pi 原生快捷键：一键展开 / 收起所有工具详情和摘要明细 |

## 开发与测试

```bash
npm test
```
