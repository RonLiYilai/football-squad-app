# Docker 练习

这份说明记录一次实际练习：在已经部署好阵容项目的深圳 Ubuntu 服务器上学习 Docker。练习期间，原来的 `squad` 服务继续跑在 `4173`，网站仍用 `http://公网IP:4173` 访问。Docker 练习改用 `8080`、`8081`、`8088` 这些端口，避免把正在用的网站停掉。

第一次部署看 [`deploy.md`](deploy.md)。之后更新代码看 [`update.md`](update.md)。

## 先记住这几个词

- **镜像**：容器的模板。`hello-world`、`nginx`、`node:lts-alpine` 都是镜像。
- **容器**：按镜像跑起来的进程。
- **端口映射**：`-p 8080:80` 表示服务器的 `8080` 转到容器里面的 `80`。
- **Dockerfile**：告诉 Docker 怎样把这个项目做成自己的镜像。
- **Compose**：用一份配置同时启动多个容器。

一个公网 IP 可以对应很多端口。每个容器占用不同的服务器端口，就能在同一台机器上同时跑多个网站。

## 开始前

```bash
sudo systemctl status squad
curl -I http://127.0.0.1:4173
```

`squad` 是 `running`，并且 `curl` 返回 `200`，说明原来的网站还在。后面每一关都先在服务器本机 `curl`。只有要从自己电脑浏览器打开时，才去安全组放行对应端口。

## 第 1 关：安装 Docker，并跑通第一个容器

这一关确认 Docker 已经装好，并且能创建、启动容器。

```bash
sudo apt update
sudo apt install -y docker.io
sudo systemctl enable --now docker
sudo docker --version
sudo docker run --rm hello-world
```

`hello-world` 会下载一个很小的测试镜像，启动容器，打印 `Hello from Docker!`，然后退出。`--rm` 表示退出后删掉这个容器。

这次实际结果是：Docker 版本已经显示出来，说明安装成功；但拉取镜像失败：

```text
failed to resolve reference "docker.io/library/hello-world:latest"
dial tcp ...:443: i/o timeout
```

原因是深圳这台大陆服务器直连 Docker Hub 超时。Docker 本身没装坏，是下载镜像的网络不通。

处理办法是给 Docker 配镜像加速，或者从能访问 Docker Hub 的电脑把镜像传上来。加速地址在阿里云容器镜像服务控制台的 **镜像工具 → 镜像加速器**，每个账号不一样。

```bash
sudo mkdir -p /etc/docker
sudo tee /etc/docker/daemon.json <<'EOF'
{
  "registry-mirrors": ["https://xxxxxx.mirror.aliyuncs.com"]
}
EOF
sudo systemctl daemon-reload
sudo systemctl restart docker
sudo docker info | grep -A 5 "Registry Mirrors"
sudo docker run --rm hello-world
```

看到 `Hello from Docker!`，第 1 关通过。后面拉 `nginx`、`node` 也走同一条下载路径。

## 第 2 关：端口映射，同时跑两个网站

这一关练习 `-p 服务器端口:容器端口`。容器里的 Nginx 仍然听 `80`，外面分别访问 `8080` 和 `8081`。

```bash
sudo docker run -d --name web1 -p 8080:80 nginx
curl -I http://127.0.0.1:8080
sudo docker run -d --name web2 -p 8081:80 nginx
curl -I http://127.0.0.1:8081
sudo docker ps
```

- `-d`：在后台运行
- `--name`：给容器起名，后面用名字查看日志、删除容器
- `docker ps`：只列出正在运行的容器

这次开第二个容器时，`docker run` 已经返回了容器 ID，但立刻 `curl` 出现：

```text
curl: (56) Recv failure: Connection reset by peer
```

容器 ID 说明容器已经创建。reset 是因为当时 Nginx 还没准备好，连接被断开。等它启动完成后再访问就正常了。

怎么看状态：

```bash
sudo docker ps -a
sudo docker logs web2
curl -I http://127.0.0.1:8081
```

- `Up`：容器正在运行
- `Exited`：容器已经停止
- 日志里出现 `ready for start up`、`start worker processes`：Nginx 已启动
- `curl` 返回 `HTTP/1.1 200 OK`：这个端口已经能访问

第 2 关通过后，本机可以这样访问：

```text
http://127.0.0.1:8080
http://127.0.0.1:8081
```

清理：

```bash
sudo docker rm -f web1 web2
```

## 第 3 关：把阵容项目做成自己的镜像

前两关用的是别人做好的镜像。这一关开始写自己的 `Dockerfile`，把阵容项目打包进去。

```bash
cd ~/football-squad-app
nano Dockerfile
```

写入：

```dockerfile
FROM node:lts-alpine
WORKDIR /app
COPY . .
ENV HOST=0.0.0.0
ENV PORT=4173
EXPOSE 4173
CMD ["node", "server.js"]
```

每一行在做什么：

- `FROM`：先准备一个已经装好 Node 的基础镜像
- `WORKDIR`：容器里的工作目录
- `COPY . .`：把项目文件拷进容器
- `ENV HOST=0.0.0.0`：让服务对外监听。如果仍听 `127.0.0.1`，外面映射端口也进不去
- `ENV PORT=4173`：容器内部继续用 4173
- `CMD`：容器启动后执行的命令

nano 保存：

1. `Ctrl+O`
2. `Enter` 确认文件名
3. `Ctrl+X` 退出

再新建 `.dockerignore`，避免把缓存和 Git 目录打进镜像：

```bash
nano .dockerignore
```

写入：

```text
data
.git
node_modules
```

构建并运行。服务器端口用 `8080`，避开正在使用的 `4173`：

```bash
sudo docker build -t squad-app .
sudo docker run -d --name squad-docker -p 8080:4173 squad-app
sudo docker ps
curl -I http://127.0.0.1:8080
sudo docker logs squad-docker
```

- `docker build -t squad-app .`：按当前目录的 `Dockerfile` 做出名为 `squad-app` 的镜像
- `-p 8080:4173`：外面访问 `8080`，转到容器里的 `4173`

这次第一次构建失败，是因为 `Dockerfile` 最初写的是：

```dockerfile
FROM node:22-alpine
```

服务器返回 `node:22-alpine: not found`。基础镜像没拿到，后面的 `squad-app` 就不会生成，容器也创建不出来。Docker Hub 上其实还有 `node:22-alpine`，只是这台机器当时没取到这个标签。

改用已经下载成功的长期支持版：

```bash
sudo docker pull node:lts-alpine
```

再把 `Dockerfile` 第一行改成 `FROM node:lts-alpine`，重新 `build` 和 `run`。`docker ps` 里 `squad-docker` 为 `Up`，`curl` 返回 `200`，第 3 关通过。

`lts-alpine` 表示当前长期支持版的 Alpine Node 镜像。这个项目能执行 `node server.js` 即可。`lts` 以后可能换成新的大版本；如果要固定版本，再改回具体标签，前提是这台服务器能拉到它。

构建时如果看到 `DEPRECATED: The legacy builder is deprecated`，这是提示，不是失败原因。

## 第 4 关：改完代码后重新发布

容器不会自动带上后来改过的文件。代码变了，要重新构建镜像，再换一个新容器。

```bash
cd ~/football-squad-app
sudo docker rm -f squad-docker
sudo docker build -t squad-app .
sudo docker run -d --name squad-docker -p 8080:4173 squad-app
curl -I http://127.0.0.1:8080
```

这和现在服务器上的更新方式不同。现在是 `git pull` 后按需 `systemctl restart squad`。Docker 练习里，改的是镜像和容器。

## 第 5 关：一台机器同时跑原来的网站和两个容器

再启动一个 Nginx 容器，当作另一个网站：

```bash
sudo docker run -d --name other-web -p 8081:80 nginx
```

这时三个入口互不影响：

```text
http://127.0.0.1:4173  → 原来的 squad 服务
http://127.0.0.1:8080  → 容器里的阵容项目
http://127.0.0.1:8081  → 容器里的 Nginx 欢迎页
```

这一关用来确认：一个 IP、多个端口、多个网站，可以同时存在。

## 第 6 关：用 Compose 做总入口

这一关练习常见网站的做法：外面只访问一个入口，由 Nginx 转到内部的阵容容器。练习时先把总入口放在 `8088`，避免一上来就占用 `80`。

```bash
mkdir -p ~/docker-lab
cd ~/docker-lab
nano nginx.conf
```

`nginx.conf`：

```nginx
server {
    listen 80;

    location / {
        proxy_pass http://squad:4173;
        proxy_set_header Host $host;
    }
}
```

`squad` 是 Compose 里的服务名。同一个 Compose 网络中，容器用服务名互相访问，不用写公网 IP。

再写 `compose.yaml`：

```yaml
services:
  squad:
    build: /root/football-squad-app
    environment:
      HOST: "0.0.0.0"
      PORT: "4173"

  portal:
    image: nginx
    ports:
      - "8088:80"
    volumes:
      - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro
    depends_on:
      - squad
```

这份配置做了三件事：

- `squad`：按项目目录构建阵容容器，不直接对公网开放端口
- `portal`：启动 Nginx，把服务器 `8088` 转到容器 `80`
- `volumes`：把刚才的 `nginx.conf` 放进 Nginx 容器，让它转发到 `squad:4173`

这次执行 `docker compose up -d --build` 时失败：

```text
docker: unknown command: docker compose
unknown shorthand flag: 'd' in -d
Failed to connect to 127.0.0.1 port 8088
```

原因是 Ubuntu 的 `docker.io` 包装好后，常常还没有 Compose。命令没跑起来，`8088` 也就没人听。正确命令是 `docker compose up -d --build`，不要写成 `docker up -d`。

安装 Compose 后再启动：

```bash
sudo apt update
sudo apt install -y docker-compose-v2
sudo docker compose version
cd ~/docker-lab
sudo docker compose up -d --build
sudo docker compose ps
curl -I http://127.0.0.1:8088
```

访问路径变成：

```text
外面访问 8088
  → portal 容器的 80
  → 内部转到 squad 容器的 4173
```

如果以后要把总入口改成真正的 `80`，先确认 `80` 没被占用，再把 `"8088:80"` 改成 `"80:80"`，并在安全组放行 `80`。

## 第 7 关：收尾

练习结束后停掉 Docker 里的容器。原来的网站不受影响。

```bash
cd ~/docker-lab
sudo docker compose down
sudo docker rm -f squad-docker other-web
sudo docker ps
sudo systemctl status squad
curl -I http://127.0.0.1:4173
```

`docker ps` 里不再有练习容器，`squad` 仍是 `running`，`http://公网IP:4173` 仍能打开，说明练习环境已经收干净。

## 常用命令

```bash
sudo docker ps                 # 看正在运行的容器
sudo docker ps -a              # 看全部容器，包括已停止的
sudo docker logs 容器名        # 看容器日志
sudo docker rm -f 容器名       # 停止并删除容器
sudo docker images             # 看本地已有镜像
sudo docker compose ps         # 看 Compose 启动的服务
sudo docker compose down       # 停止并删除这一组 Compose 容器
```
