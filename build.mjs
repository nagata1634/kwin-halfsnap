// 1 つのファイルにまとめる道具。
//   node build.mjs           読みやすい版（dist/readable.js）と圧縮した版（dist/min.js）を作り、package/ に読みやすい版を入れる
//   node build.mjs --min     package/ に圧縮した版を入れる
//   node build.mjs --check   package/ が src/ と koma の core から作ったものと同じか見る
// 圧縮には esbuild を使う（npm install。別の場所のものを使うなら ESBUILD=そのフォルダ）。無ければ読みやすい版だけ作る。
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const core = path.join(process.env.KOMA || path.join(root, "../koma"), "core/grid.js");
const target = path.join(root, "package/contents/code/main.js");
const banner = [
    "// Half Snap — SPDX-License-Identifier: MIT",
    "// 作られたファイル。直すのは src/ と koma の core/grid.js（https://github.com/nagata1634/kwin-halfsnap）",
    "",
].join("\n");

function readable() {
    const sources = fs.readdirSync(path.join(root, "src")).filter((f) => f.endsWith(".js")).sort();
    const parts = [[`koma core/grid.js`, core], ...sources.map((f) => [`src/${f}`, path.join(root, "src", f)])];
    return banner + parts.map(([name, file]) => `\n// ======== ${name} ========\n${fs.readFileSync(file, "utf8").trim()}\n`).join("");
}

async function minified(code) {
    let esbuild;
    try {
        esbuild = createRequire(import.meta.url)(process.env.ESBUILD || "esbuild");
    } catch {
        return null;
    }
    // KWin の JavaScript に合わせて es2016。まとめ（bundle）はしないので、外側の名前は残り、試験も同じように動く
    const { code: out } = await esbuild.transform(code, { minify: true, target: "es2016", charset: "utf8", legalComments: "none" });
    return banner + out;
}

const plain = readable();
const small = await minified(plain);
if (process.argv.includes("--check")) {
    const now = fs.readFileSync(target, "utf8");
    if (now !== plain && now !== small) {
        console.error("package/ が古いです。node build.mjs で作り直してください");
        process.exit(1);
    }
    console.log(`package/ は最新（${now === plain ? "読みやすい版" : "圧縮した版"}）`);
} else {
    if (process.argv.includes("--min") && !small) {
        console.error("esbuild がありません（npm install）");
        process.exit(1);
    }
    fs.mkdirSync(path.join(root, "dist"), { recursive: true });
    fs.writeFileSync(path.join(root, "dist/readable.js"), plain);
    if (small) fs.writeFileSync(path.join(root, "dist/min.js"), small);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, process.argv.includes("--min") ? small : plain);
    const size = (text) => `${(Buffer.byteLength(text) / 1024).toFixed(1)}KB`;
    console.log(`読みやすい版 ${size(plain)}${small ? ` → 圧縮した版 ${size(small)}（${Math.round((1 - small.length / plain.length) * 100)}% 減・文字数）` : "（esbuild が無いので圧縮なし）"}`);
}
