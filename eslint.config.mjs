import next from "eslint-config-next";

const config = [
  ...next,
  { ignores: [".next/**", "node_modules/**", "data/**", "coverage/**", "public/mediapipe/**", "next-env.d.ts"] },
  {
    rules: {
      "no-console": ["warn", { allow: ["warn", "error"] }],
      eqeqeq: ["error", "always"],
    },
  },
  { files: ["scripts/**"], rules: { "no-console": "off" } },
];

export default config;
