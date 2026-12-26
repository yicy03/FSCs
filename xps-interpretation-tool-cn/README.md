# XPS 解析台中文版 13.0 源码

本目录包含中文界面、谱库和计算模块。12.0 的多谱图对比模块已补入 `src/compare12.js`。13.0 的中英文版均使用相邻的 [xps-figures](../xps-figures/README.md) 制图目录。单页构建后可离线使用，详见[操作说明](../XPS-Interpretation.README.md)。

## 构建与复核

在本目录执行以下命令。构建需要 Python 3 和 Node.js，构建脚本检查合并后的内联 JavaScript 语法。可在命令末尾传入自选 HTML 输出路径。

```sh
python3 build.py
```

制图测试使用 Node.js 20 或以上版本与 linkedom。中英文共用测试驱动，测试使用合成数据。

```sh
deps=$(mktemp -d)
npm install --prefix "$deps" linkedom@0.18.12
export NODE_PATH="$deps/node_modules"
node ../xps-figures/test.cjs ../XPS-Interpretation.html
```

如需复核历史实测输入和重新生成英文翻译，见[英文源码说明](../xps-interpretation-tool/README.md)。42 份实测谱、308 份历史文件及基准驱动需另行提供。
