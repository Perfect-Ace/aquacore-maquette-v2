// Builds the demo for GitHub Pages and publishes it on the gh-pages branch (generated files only).
// Usage: npm run deploy
import { execSync } from "node:child_process";
import { copyFileSync, rmSync, writeFileSync } from "node:fs";

const run = (cmd, opts = {}) => execSync(cmd, { stdio: "inherit", ...opts });
const remote = execSync("git remote get-url origin").toString().trim();

rmSync("dist", { recursive: true, force: true }); // also clears the git folder of the previous publish
run("npm run build", { env: { ...process.env, PAGES_BASE: "/aquacore-maquette-v2/" } });
copyFileSync("dist/index.html", "dist/404.html"); // pages like /analyse still open after a reload
writeFileSync("dist/.nojekyll", "");

run("git init -q -b gh-pages", { cwd: "dist" });
run("git add -A", { cwd: "dist" });
run('git -c user.name="Perfect-Ace" -c user.email="noreply@github.com" commit -q -m "Publier la maquette"', { cwd: "dist" });
run(`git push -q -f ${remote} gh-pages`, { cwd: "dist" });
console.log("Publié : https://perfect-ace.github.io/aquacore-maquette-v2/");
