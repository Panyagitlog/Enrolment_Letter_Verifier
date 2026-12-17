// ESLint flat config: recommended JavaScript rules for the renderer, main process, preload and tests.
import js from "@eslint/js";

const browser = { window: "readonly", document: "readonly", navigator: "readonly", console: "readonly", setTimeout: "readonly", clearTimeout: "readonly", setInterval: "readonly", clearInterval: "readonly", URL: "readonly", Blob: "readonly", FileReader: "readonly", TextEncoder: "readonly", TextDecoder: "readonly", crypto: "readonly", fetch: "readonly", AbortController: "readonly", Image: "readonly", requestAnimationFrame: "readonly", cancelAnimationFrame: "readonly", OffscreenCanvas: "readonly", Worker: "readonly", ImageData: "readonly", structuredClone: "readonly", performance: "readonly", File: "readonly", location: "readonly", history: "readonly", Event: "readonly", MouseEvent: "readonly", KeyboardEvent: "readonly", atob: "readonly", btoa: "readonly" };
const node = { ...browser, Response: "readonly", process: "readonly", Buffer: "readonly", __dirname: "readonly", __filename: "readonly", module: "readonly", require: "readonly", exports: "readonly", global: "readonly" };

export default [
  { ignores: ["dist/**", "release/**", "node_modules/**", "public/**", "coverage/**"] },
  js.configs.recommended,
  {
    files: ["src/**/*.{js,jsx}"],
    languageOptions: { ecmaVersion: 2022, sourceType: "module", globals: browser, parserOptions: { ecmaFeatures: { jsx: true } } },
    rules: { "no-unused-vars": ["warn", { argsIgnorePattern: "^[_A-Z]", varsIgnorePattern: "^[A-Z_]" }] },
  },
  {
    files: ["electron/**/*.cjs", "scripts/**/*.mjs", "tests/**/*.mjs", "vite.config.js", "eslint.config.js"],
    languageOptions: { ecmaVersion: 2022, sourceType: "module", globals: node },
    rules: { "no-unused-vars": ["warn", { argsIgnorePattern: "^_" }] },
  },
];
