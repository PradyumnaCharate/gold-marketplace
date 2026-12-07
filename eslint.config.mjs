import next from "eslint-config-next";

const config = [
  ...next,
  { ignores: [".next/**", "node_modules/**", "scripts/**", "public/mediapipe/**", "next-env.d.ts"] },
  { rules: {
      "react-hooks/set-state-in-effect": "off",
      // false positive: `handleSubmit(submit)` hands a callback to react-hook-form, it is not called during render (the refs are double-submit guards)
      "react-hooks/refs": "off",
    }, },
];

export default config;
