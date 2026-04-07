#!/bin/bash

app_env=${1:-development}

# Development environment commands
dev_commands() {
    echo "Running development environment commands..."
    export NODE_ENV=development
    # 启动后端 API（Express + Mongoose）
    node "src/index.js"
}

# Production environment commands
# ※Compiled before release
prod_commands() {
    echo "Running production environment commands..."
    export NODE_ENV=production
    # 生产启动同一入口；PORT/MONGODB_URI/JWT_SECRET 由运行环境注入
    node "src/index.js"
}

# Check environment variables to determine the running environment
if [ "$app_env" = "production" ] || [ "$app_env" = "prod" ] ; then
    echo "Production environment detected"
    prod_commands
else
    echo "Development environment detected"
    dev_commands
fi
