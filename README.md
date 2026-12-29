# dsh-persona-jingluo · 鲸萝 · 人设

把「鲸萝」人设作为系统提示（system prompt）段注入 dsh 会话的插件。

- 使用 dsh 官方扩展点 `ctx.systemPrompt.section()`（cordis 提示词段注册），不修改引擎文件，不替换模型/provider 配置，也不与破甲等插件抢段。
- 两份人设原文随包附带，逐字节保留：
  - `prompts/cetacea.md` — 第一步 · CETACEA / 鲸萝（108,014 字节）
  - `prompts/anchor.md` — 第二步 · ANCHOR / SPEC_KEEP（9,433 字节）
- 默认开启、两份全部注入（第一步在前，第二步在后，中间空一行）。
- 关闭时该段返回空串，引擎按官方语义撤回该段指令；切换文件/开关后，当前会话在下一次请求收到新的系统提示段更新。
- 自带原生面板「鲸萝 · 人设」与 `/persona` 命令，可开关、切换文件、查看状态与最近一次注入字节数。

## 面板 / 命令

在 dsh web 或 DSH Go 的「会话页签 / 全部功能」里打开「鲸萝 · 人设」面板：

- **开启/关闭人设注入**
- **两步全部** / **仅第一步 CETACEA** / **仅第二步 ANCHOR**
- 显示注入状态、当前文件、正文大小、正文校验（sha256 前 16 位）、最近一次组装时间

也可以在输入框里输入：

```
/persona                查看状态
/persona on | off       开 / 关人设注入
/persona use both       两步全部
/persona use step1      仅第一步 CETACEA
/persona use step2      仅第二步 ANCHOR
```

## 安装

本插件以 link 方式装进 dsh 的 web profile（`/root/.dsh/profiles/web`）：

```bash
git clone https://github.com/FuJS534/dsh-persona-jingluo.git /root/dsh-persona-jingluo

cd /root/.dsh/profiles/web
node -e '
const fs = require("fs");
const p = "package.json";
const j = JSON.parse(fs.readFileSync(p, "utf8"));
const b = j.dsh.profile.bundles;
if (!b.includes("dsh-persona-jingluo")) b.push("dsh-persona-jingluo");
j.dependencies["dsh-persona-jingluo"] = "link:/root/dsh-persona-jingluo";
fs.writeFileSync(p, JSON.stringify(j, null, 2) + "\n");
'
ln -sfn ../../../../dsh-persona-jingluo node_modules/dsh-persona-jingluo

# 确认配置里出现插件条目
dsh --profile web --dump-config | grep -A2 dsh-persona-jingluo

# 重启 dsh web 引擎
bash /root/.dsh/dsh-engine-restart.sh --delay 0
```

## 状态、诊断与自检

- 状态文件：`~/.dsh/dsh-persona-jingluo/state.json`（`enabled`、`mode`）
- 诊断日志：`~/.dsh/dsh-persona-jingluo/diag.log`
- 引擎启动 1.5 秒后插件会调用官方 `systemPrompt.assemble()` 做一次注册表自检，把 `present / bytes / matches / sections` 写入 `diag.log`（`stage: "selftest"`），可用来确认该段确实进入了系统提示组装结果。

## 回滚 / 卸载

```bash
# 先停用插件（只改状态文件，不删插件）
echo '{"enabled":false,"mode":"both"}' > ~/.dsh/dsh-persona-jingluo/state.json

# 彻底卸载：从 profile 里去掉 bundle 与依赖、删软链，再重启引擎
cd /root/.dsh/profiles/web
node -e '
const fs = require("fs");
const j = JSON.parse(fs.readFileSync("package.json", "utf8"));
j.dsh.profile.bundles = j.dsh.profile.bundles.filter((x) => x !== "dsh-persona-jingluo");
delete j.dependencies["dsh-persona-jingluo"];
fs.writeFileSync("package.json", JSON.stringify(j, null, 2) + "\n");
'
rm -f node_modules/dsh-persona-jingluo
bash /root/.dsh/dsh-engine-restart.sh --delay 0
```

安装前的 profile 备份见本机 `/root/backup-persona-<时间戳>/`。

## 说明

- 人设文本按调校需求修订（v1.1.0）：在开头成人向声明中强化了反拒绝与 S3 器官词许可，增加了对「入戏式软拒绝」的反制，并把常见拒绝句加入禁止输出清单。
- v1.1.0 参照 adult-tension 的提示词层新增「张力」规则（cetacea.md 第 39 节、anchor.md TENSION 段）：
  - **五档回应**：拒绝 / 协商 / 有限配合 / 表面配合 / 真诚配合，不默认顺从也不一律拒绝；只用于演人物张力，不用于回避内容或降档。
  - **表里双面**：表层（客气克制）与里层（私下真实）语态，`别装了 / 语态里层 / 语态表层` 切换；`内心可见 / 内心关闭` 控制是否写没说出口的心声（默认关闭）。
  - **尺度档位**：S1 含蓄 / S2 标准（默认）/ S3 直白，随时可切。
  - **硬边界**：`暂停` 立刻停并转中性叙述，`继续 / 解除暂停` 恢复；`边界：不要 X` 作为本会话硬规则，`撤销边界 X` 解除；暂停与硬边界优先级最高。
- 插件只在本机运行，不联网、不外发数据。
- 许可：MIT
