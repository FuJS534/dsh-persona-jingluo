#!/bin/sh
# dsh-persona-jingluo 一键安装：把「鲸萝 · 人设」插件装进 dsh / dsh-go 的 profile。
#
#   sh install.sh                 装插件（link 到本仓库），提示重启
#   sh install.sh --dry           只预演，不写任何文件
#   sh install.sh --copy          复制到 profile 的 node_modules（不依赖本仓库路径）
#   sh install.sh --profile web   指定 profile（默认 web）
#
# 注意：本仓库是 dsh / dsh-go 插件（源码 + 提示词段），不是 Android APK。
#       本脚本不会重启引擎，装完由你自己划掉 App 重开或运行重启脚本。
set -e

DSH_ROOT="${DSH_HOME:-$HOME/.dsh}"
DSH_ROOT="${DSH_ROOT%/}"
HERE=$(cd "$(dirname "$0")" && pwd)
PKG_NAME=dsh-persona-jingluo
PROFILE=web
MODE=link
DRY=0

while [ $# -gt 0 ]; do
  case "$1" in
    --dry)       DRY=1; shift ;;
    --copy)      MODE=copy; shift ;;
    --link)      MODE=link; shift ;;
    --profile)
      if [ -z "$2" ]; then
        printf '✖ --profile 后面要跟 profile 名（例如 web）\n' >&2; exit 1
      fi
      PROFILE=$2; shift 2 ;;
    --profile=*) PROFILE=${1#--profile=}; shift ;;
    -h|--help)
      sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//'
      exit 0 ;;
    *) printf '✖ 不认识的参数：%s\n' "$1" >&2; exit 1 ;;
  esac
done

say() { printf '%s\n' "$*"; }
die() { printf '✖ %s\n' "$*" >&2; exit 1; }

[ -f "$HERE/package.json" ] || die "找不到 $HERE/package.json，请在仓库目录里运行本脚本。"
[ -f "$HERE/lib/index.js" ] || die "仓库不完整：缺少 lib/index.js。请重新下载/克隆仓库。"

PROFILE_DIR="$DSH_ROOT/profiles/$PROFILE"
PROFILE_PKG="$PROFILE_DIR/package.json"
[ -f "$PROFILE_PKG" ] || die "找不到 profile「$PROFILE」（$PROFILE_PKG）。先确认 dsh 已初始化，或用 --profile 指定其它 profile。"

NM_DIR="$PROFILE_DIR/node_modules"
TARGET="$NM_DIR/$PKG_NAME"
STAMP=$(date +%Y%m%d-%H%M%S)
BACKUP_DIR="$PROFILE_DIR/backup-$PKG_NAME-$STAMP"

say "▸ 安装 $PKG_NAME（profile：$PROFILE，模式：$MODE）"
say "  仓库：$HERE"
say "  profile：$PROFILE_DIR"
say ""

if [ "$DRY" = "1" ]; then
  say "  [预演] 会备份 $PROFILE_PKG 到 $BACKUP_DIR/package.json"
  if [ "$MODE" = "link" ]; then
    say "  [预演] 会设置 $TARGET -> $HERE 的软链"
  else
    say "  [预演] 会把仓库文件复制到 $TARGET"
  fi
  say "  [预演] 会在 $PROFILE_PKG 的 dependencies 和 dsh.profile.bundles 里登记 $PKG_NAME"
  say ""
  say "预演完成，没有改动任何文件。去掉 --dry 重跑即可安装。"
  exit 0
fi

# 1. 备份 profile/package.json
mkdir -p "$BACKUP_DIR"
cp "$PROFILE_PKG" "$BACKUP_DIR/package.json"
say "  备份：$BACKUP_DIR/package.json"

# 2. 放进 profile 的 node_modules
mkdir -p "$NM_DIR"
if [ -e "$TARGET" ] || [ -L "$TARGET" ]; then
  if [ -L "$TARGET" ] || [ "$MODE" = "copy" ]; then
    rm -rf "$TARGET"
  else
    mv "$TARGET" "$BACKUP_DIR/node_modules-$PKG_NAME"
    say "  旧目录已移到：$BACKUP_DIR/node_modules-$PKG_NAME"
  fi
fi
if [ "$MODE" = "link" ]; then
  ln -sfn "$HERE" "$TARGET"
  DEP_VALUE="link:$HERE"
  say "  ✔ 已链接：$TARGET -> $HERE"
else
  mkdir -p "$TARGET"
  cp -R "$HERE"/. "$TARGET"/
  rm -rf "$TARGET/.git" "$TARGET"/backup-*
  DEP_VALUE="file:./node_modules/$PKG_NAME"
  say "  ✔ 已复制插件到：$TARGET"
fi

# 3. 在 profile/package.json 里登记 dependencies + dsh.profile.bundles
PKG_DIR="$PROFILE_DIR" PKG_NAME="$PKG_NAME" DEP_VALUE="$DEP_VALUE" node -e '
  const fs = require("fs");
  const path = require("path");
  const p = path.join(process.env.PKG_DIR, "package.json");
  const j = JSON.parse(fs.readFileSync(p, "utf8"));
  j.dsh = j.dsh || {};
  j.dsh.profile = j.dsh.profile || {};
  j.dsh.profile.bundles = Array.isArray(j.dsh.profile.bundles) ? j.dsh.profile.bundles : [];
  if (!j.dsh.profile.bundles.includes(process.env.PKG_NAME)) j.dsh.profile.bundles.push(process.env.PKG_NAME);
  j.dependencies = j.dependencies || {};
  j.dependencies[process.env.PKG_NAME] = process.env.DEP_VALUE;
  fs.writeFileSync(p, JSON.stringify(j, null, 2) + "\n");
'
say "  ✔ 已在 $PROFILE_PKG 登记 $PKG_NAME"

say ""
say "════════════════════════════════════════"
say " 装好了"
say "════════════════════════════════════════"
say ""
say "▸ 最后一步：重启 dsh / dsh-go 引擎让插件生效（本脚本不会自动重启）"
say ""
say "  · 手机上的 dsh-go：从屏幕最底下往上划，把这个 App 的卡片划掉，再点图标重开。"
say "  · 如果本机有 ~/.dsh/dsh-engine-restart.sh，也可以自己运行："
say "      bash $DSH_ROOT/dsh-engine-restart.sh --delay 0"
say ""
say "▸ 确认状态"
say "  dsh --profile $PROFILE --dump-config | grep -A2 $PKG_NAME"
say ""
say "▸ 卸载：从 $PROFILE_PKG 去掉 $PKG_NAME 的 bundle / 依赖，删掉 $TARGET，再重启。"
say "  本次备份在：$BACKUP_DIR"
say ""
