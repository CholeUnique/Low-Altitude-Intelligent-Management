# 低空智慧服务 Web 端本地开发

首次接手先看 [开发规范](AGENTS.md) 和 [项目交接文档](docs/project-handover.md)。目录、业务路由与验证命令都在交接文档中。

## 启动

使用 npm 和满足锁定版 Vite 要求的 Node.js（`^20.19.0 || >=22.12.0`）。在仓库根目录执行以下命令。已有匹配依赖时可直接启动，`npm ci` 会重新安装依赖。

```sh
npm ci
npm run dev
```

打开终端输出的本地地址，默认登录页为 [http://localhost:5173/login](http://localhost:5173/login)。使用目标环境的有效账号登录，进入后核对当前部门。登录页使用真实认证，`src/mocks/` 中的示例数据不能用作登录身份。

## 连接后端

浏览器通过同源 `/api` 访问业务接口。[Vite](vite.config.ts) 开发代理使用 `API_PROXY_TARGET`。只切换本机开发环境时，在根目录的 `.env.development.local` 新增或修改这一项，保留其他设置并重启开发服务。

```dotenv
API_PROXY_TARGET=http://backend.example.com:8080
```

示例中的地址要替换为目标后端的协议、主机和端口，不要重复拼接 `/api`。本机覆盖文件由 Git 忽略。设施上报二维码使用的前端公开地址由 `VITE_PUBLIC_APP_URL` 控制，生产代理另见 [Nginx 配置](deploy/nginx.conf)。

## 检查

应用类型检查用 `npm run type-check -- -p tsconfig.app.json`。按 [验证索引](docs/project-handover.md#按需验证) 选择受影响模块的测试。日常调试使用开发服务即可，只有用户明确要求打包时才运行构建。
