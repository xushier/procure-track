# procure-track · 在途采购管理

在途采购订单台账系统，支持交期预警、入库跟踪、Excel 导入导出、多用户与操作审计。后端 FastAPI + SQLite，前端为无构建的原生 ES Modules，单容器即可部署，镜像同时支持 `amd64` 与 `arm64`。

## 功能

- 采购订单台账：筛选、全文搜索、排序、分页与懒加载（默认）
- 列显隐设置、自定义下拉 / 组合框 / 日历控件
- 交期预警：可配置 N 天，临期与逾期订单整行高亮
- Excel 导入（追加 / 覆盖）与当前筛选结果导出
- 自动计算总价（单价 × 采购数量）、剩余入库数量（采购数量 − 累计入库数量）
- 回收站：软删除、恢复与彻底删除
- 多用户与角色权限、操作日志审计
- 数据库备份下载与恢复
- 站点名称 / Logo 自定义，明暗模式与 6 套主题色
- 响应式布局，侧边栏可折叠

## 技术栈

- Python 3.12 / FastAPI / Uvicorn / SQLite（WAL）
- 原生 HTML + CSS + ES Modules，无前端构建步骤
- 认证：PBKDF2 密码哈希 + HttpOnly Cookie 会话

## 快速部署

```bash
docker compose up -d
```

- 访问地址：`http://<服务器 IP>:8080`
- 默认管理员：`admin / admin123`，首次启动前可通过环境变量修改初始密码

```bash
INITIAL_ADMIN_PASSWORD='你的密码' docker compose up -d
```

镜像地址为 `ghcr.io/xushier/procure-track:latest`。如果 GHCR 包为私有，需要先登录：

```bash
echo "<你的 GitHub Token>" | docker login ghcr.io -u <用户名> --password-stdin
```

也可以在 GitHub 的 Package settings 中把镜像可见性改为 Public。

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `INITIAL_ADMIN_PASSWORD` | `admin123` | 首次启动创建管理员时使用的密码，账号创建后可移除 |
| `DATA_DIR` | `/data` | 数据库所在目录 |
| `TZ` | `Asia/Shanghai` | 容器时区 |

## 数据持久化与恢复

`docker-compose.yml` 将宿主机 `./data` 挂载到容器 `/data`，数据库文件为 `./data/qhe.db`。

推荐在系统设置中使用“下载备份 / 上传备份恢复”，生成的备份是 SQLite 的一致性快照，不依赖同目录的 WAL 文件。

手动替换数据库时，务必先停止服务并清理 WAL 旁文件：

```bash
docker compose down
rm -f data/qhe.db data/qhe.db-wal data/qhe.db-shm
cp /path/to/qhe-backup.db data/qhe.db
docker compose up -d
```

> SQLite 开启 WAL 后，运行中的最新数据可能位于 `qhe.db-wal`。服务运行时只复制 `qhe.db` 可能得到不含数据的旧快照，因此请使用上述步骤或系统内置备份功能。

## 本地开发

```bash
python -m venv .venv
.venv\Scripts\activate        # Windows
pip install -r requirements.txt
python -m uvicorn app.main:app --reload
```

默认监听 `http://127.0.0.1:8000`。

## 镜像构建

推送代码到 `main` 分支后，GitHub Actions 自动构建并推送镜像，**一次构建同时产出两个标签**：

- `ghcr.io/xushier/procure-track:latest`
- `ghcr.io/xushier/procure-track:v<APP_VERSION>`

镜像为多架构（`linux/amd64`、`linux/arm64`）。`Dockerfile` 的依赖阶段固定运行在构建机原生架构，通过 pip 的 `--platform` 直接下载目标架构 wheel，最终阶段只做 COPY，因此 **arm64 构建不依赖 QEMU 指令模拟**，构建耗时接近 amd64。

## 版本发布流程

应用代码有变更时，每次推送前同步完成：

1. 修改 `app/main.py` 的 `APP_VERSION`
2. 在 `app/main.py` 的 `CHANGELOG` 增加对应版本记录
3. 同步 `app/static/js/app.js` 的版本号与静态资源 `?v=` 缓存标识
4. 功能或部署方式变化时更新本 README
5. 提交并推送后，由 CI 生成 `latest` 与 `v<APP_VERSION>` 两个镜像标签

CI 会校验版本号、CHANGELOG、前端版本与缓存标识是否一致，不一致将直接失败。仅文档或 CI 配置变更可不升级版本。

## 目录结构

```
app/
  main.py          # API、路由、版本与 Changelog
  db.py            # SQLite 初始化与连接
  excel_io.py      # Excel 导入导出
  security.py      # 认证与会话
  static/          # 前端页面、样式与脚本
.github/workflows/docker.yml
Dockerfile
docker-compose.yml
requirements.txt
```

## 隐私与数据安全

- `data/`、`*.db`、`*.db-wal`、`*.db-shm`、`*.xlsx`、`.env`、`*.log` 均已在 `.gitignore` 与 `.dockerignore` 中排除
- 仓库不包含任何业务数据、备份或环境变量文件，首次启动数据库为空
- 请勿在 Issue、提交或日志中粘贴数据库、备份文件或访问令牌

## 许可证

暂未指定许可证。
