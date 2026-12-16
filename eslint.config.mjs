import parser from "@typescript-eslint/parser";

export default [{
  files: ["**/*.ts"],
  languageOptions: { parser },
  rules: {
    "no-async-promise-executor": "error",
    "no-constant-binary-expression": "error",
    "no-duplicate-case": "error",
    "no-eval": "error",
    "no-fallthrough": "error",
    "no-promise-executor-return": "error",
    "no-unsafe-finally": "error",
    "no-unreachable": "error",
    "no-throw-literal": "error",
    "eqeqeq": ["error", "always", { null: "ignore" }],
  },
}];
