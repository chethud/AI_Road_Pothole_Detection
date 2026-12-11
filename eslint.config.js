import globals from 'globals'
export default [{files:['src/**/*.{js,jsx}','app/**/*.{js,jsx}','scripts/*.mjs'],
  languageOptions:{globals:{...globals.browser,...globals.node},parserOptions:{ecmaFeatures:{jsx:true}}},
  rules:{'no-undef':'error','no-unreachable':'error','no-dupe-keys':'error'}}]
