# Project context

BD GeoIntel is a GIS and district-intelligence prototype for Bangladesh. It uses React 18, Vite, Tailwind 3, React Leaflet 4, Recharts, and lucide-react. Data is bundled in `src/data/districtsData.js`; the current dataset contains 10 hand-written district records. The chat panel uses keyword-based canned responses, not an LLM or RAG service. Requirement IDs (FR-xx, AIR-xx) refer to the SE-331 SRS and should remain in relevant comments.

# Non-negotiable rules

1. Do not invent statistics. Numeric data needs a value, year, source, and URL. Use `null` and display “Data unavailable” when a value cannot be verified.
2. Never put API keys in client code. LLM and embedding calls must go through a server.
3. Do not claim a capability exists unless it is implemented. UI text must accurately describe RAG, authentication, sources, and district coverage.
4. Follow the Rules of Hooks; do not call hooks after an early return.
5. Make one focused change at a time. Keep diffs small and avoid unrelated refactoring.
6. Preserve the existing dark slate, emerald, and indigo design language.
7. Keep controls keyboard reachable, give icon-only buttons accessible names, and avoid hover-only menus.
8. Use “Chattogram” in display text and retain “Chittagong” as a search alias. Use “Chattogram” as the division identifier.
9. Bangladesh has eight divisions: Barishal, Chattogram, Dhaka, Khulna, Mymensingh, Rajshahi, Rangpur, and Sylhet. Use BBS Census 2022 as the demographic baseline; coordinates are `[latitude, longitude]` in EPSG:4326.
10. After each task, run `npm run build` and `npm run lint`, list changed files, and state what was not done.

# Definition of done

Changes should build and lint cleanly, avoid browser-console errors, work at 375px and 1440px, include tests for new logic, and cite sources for data changes. Keep the app operable on Windows 11. Prefer free, efficient, robust tools and services.