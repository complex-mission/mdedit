.PHONY: dev build run clean

# 开发：esbuild 监听改动自动重打包，另开一个终端跑 make run
dev:
	cd web && npm run dev

# 打包前端 + 编译单个二进制（静态资源已内嵌）
build:
	cd web && npm install && npm run build
	go build -o mdedit .

run:
	go run . -addr 127.0.0.1:10384 -data ./data

test:
	cd web && node smoke-test.mjs

clean:
	rm -f mdedit web/static/bundle.js
