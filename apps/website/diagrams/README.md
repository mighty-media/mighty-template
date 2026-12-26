# Diagrams of the documentation

The sources are Mermaid files; the docs show the pictures in `public/diagrams`. After a change,
render them again from this folder (needs Chrome). This is a manual step; the tool is fetched for it and
is not a dependency of the project:

```bash
for file in *.mmd; do
  npx -y @mermaid-js/mermaid-cli@12.2.0 -c mermaid.json -b transparent \
    -I "${file%.mmd}" -i "$file" -o "../public/diagrams/${file%.mmd}.svg"
  # Screen readers know what an svg is; the linter refuses the extra role.
  sed -i 's/ role="graphics-document document"//' "../public/diagrams/${file%.mmd}.svg"
done
```

Colours say who acts, the same in every diagram: `:::person`, `:::agent`, `:::review`, `:::auto`,
and `:::stop` for where something waits. The tones are chosen for white text on light and dark pages.
