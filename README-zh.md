# claufice

[English](./README.md) | 繁體中文

![Claude Office: every session, a teammate.](./assets/claufice.png)

**Claude Office** 是 [Claude Code](https://docs.claude.com/en/docs/claude-code) CLI 的網頁辦公室。每位員工是 `~/office` 底下的一個資料夾，在你的機器上的 tmux 裡跑著自己的 `claude` session。用瀏覽器打開辦公室，就能新增員工、一眼看出誰在工作、誰需要你，也能走進任何人的座位，在即時終端機裡和他一起工作，自己完全不用開終端機。

- **真正的 session，沒有任何模擬。** 每位員工都是你平常在用的 `claude` CLI，有自己的資料夾、自己的對話。不需要 API key，也不用 Agent SDK：它直接在主機上執行 CLI。
- **知道誰需要你。** Hooks 會回報每位員工正在做什麼。有人要求權限、提出問題或出錯時，你會收到頁面內提示、桌面通知、分頁標題上的數字，以及上方列的鈴鐺。
- **持續執行的 session。** Session 在 tmux 裡，與網頁伺服器分開：關掉網頁或重啟後端都不會打斷員工，主機重開機後，原本在上班的員工也會回來。
- **說你的語言。** 介面支援繁體中文和英文，預設跟隨瀏覽器，也可以自己選。
- **管理團隊。** 新增員工、下班、重新啟動、中斷目前工作、編輯員工的職稱與職務說明（他的 `CLAUDE.md`）、解僱與重新聘用。除非你說要刪，否則什麼都不會被刪掉。
- **交付檔案。** 把檔案或整個資料夾上傳到員工的 `upload/`，在網頁上瀏覽、下載、改名、刪除，也能直接編輯文字檔。

## 運作方式

```text
瀏覽器（React、xterm.js）
   │  REST：團隊             WebSocket：每個座位一個即時終端機
claufice（Go）
   │  每個打開的終端機一個 PTY：tmux attach
tmux server（socket "claufice"）
   │  每位員工一個 session：claude，在 ~/office/<folder> 中
   └─ claude hooks ──► claufice：每位員工正在做什麼
```

## 需求

- Linux
- [tmux](https://github.com/tmux/tmux) 3.2 以上
- [claude CLI](https://docs.claude.com/en/docs/claude-code)，已在這台機器上完成設定並登入

## 從 deb 安裝

在 Debian 或 Ubuntu（amd64）上，以之後要執行 claufice 的使用者身分（不是 root）執行：

```bash
curl -fsSL https://raw.githubusercontent.com/Alonza0314/claufice/main/install.sh | bash
```

它會安裝 claufice 需要的東西（curl、tmux、claude CLI）、最新 release 的 `.deb`、你的設定檔 `~/.config/claufice/config.yaml`（會詢問登入帳號密碼：直接按 Enter 沿用 `admin` / `0000`），並把辦公室以 systemd user service 啟動，登出後和開機時都會繼續執行。登入 claude 要由你自己完成：腳本會詢問是否要登入，或之後再執行 `claude`。選項放在 `bash -s --` 後面，例如 `-v v1.0.0` 指定某個 release，`-y` 表示什麼都不問。

移除（員工的資料夾和對話會保留；加上 `-p` 也會刪除你的設定檔和資料庫）：

```bash
curl -fsSL https://raw.githubusercontent.com/Alonza0314/claufice/main/uninstall.sh | bash
```

如果想改從原始碼建置，請見[開發](./docs/zh/development.md#從原始碼建置與執行)。

接著打開 `http://<host>:9999`（從原始碼建置的是 `8889`），登入後聘用你的第一位隊友：填名字、資料夾名稱，以及他可以不經詢問做多少事。第一次啟動時，claude 會詢問是否信任這個新資料夾，請在座位的終端機裡回答。然後告訴你的隊友他的職務是什麼。

> **任何能登入辦公室的人，都能透過員工在這台機器上執行指令。** claufice 會監聽所有網路介面：請更改預設的帳號密碼，並用防火牆、SSH tunnel 或 Tailscale 保護這個連接埠。請見[安全性](./docs/zh/security.md)。

## 文件

| 文件 | 內容 |
| - | - |
| [使用辦公室](./docs/zh/usage.md) | 新增員工、座位、狀態與通知、管理與解僱員工 |
| [設定](./docs/zh/configuration.md) | `config.yaml` 的每個欄位 |
| [部署](./docs/zh/deployment.md) | 執行方式、`.deb` 套件與其服務、建置 release、遠端存取 |
| [安全性](./docs/zh/security.md) | 辦公室能在你的機器上做什麼，以及登入如何受到保護 |
| [開發](./docs/zh/development.md) | 建置、專案結構、新增 API、測試與相依套件 |

## 授權

[Apache License 2.0](./LICENSE)
