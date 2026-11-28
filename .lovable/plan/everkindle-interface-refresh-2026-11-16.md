# Everkindle interface refresh

## What the review found
Reviewed the signed-in Home, Atlas, Lore and map screens, plus both themes and the phone Home screen.

- **Home undersells the world:** recent entries dominate, while the atlas is a small text link. There is little visual identity beyond the project name.
- **Navigation feels flat:** seven destinations have equal weight; project controls, theme switching and account actions compete for space.
- **The map editor is difficult to read:** several icon-only controls, a separate layer selector and a dense lens strip obscure the current editing context.
- **Lists need better hierarchy:** small atlas previews and similarly styled lore cards make different types of content difficult to scan.
- **Light mode needs more definition:** parchment surfaces blend together. Dark mode needs clearer separation rather than additional glow.

## Visual direction: an editorial storyteller’s workspace
Keep Everkindle recognisable while replacing the current colour palette. Balance characters, lore, history and maps: the atlas is one part of the creative experience, not the centre of every page. Use a sidebar workspace with a balanced editorial overview, rather than a map-led dashboard.

- Use **Instrument Serif** for world names and editorial headings and **Work Sans** for body text and controls. Retain a comfortable long-form reading experience.
- Apply the selected **Mineral & Teal** palette: mineral white **#F4F7F6**, graphite **#252D30**, teal **#287D78**, and muted coral **#D97868**. Light mode uses mineral surfaces with graphite text; dark mode uses graphite surfaces with mineral text. Teal anchors selected states and coral provides restrained complementary accents. Derive accessible foreground and surface variations through shared tokens; verify contrast rather than using every swatch as text.
- Retain the blue → red → orange → gold flame for principal creation actions and Spark. Supporting actions use quieter treatments.
- Use existing maps, lore covers and group banners as meaningful imagery—no invented world content or decorative stock artwork.
- Consistent 8px corners, comfortable controls, restrained transitions, and visible keyboard focus. Respect reduced-motion settings.

## 1. Navigation and shared theme
- Group existing destinations under **Worldbuilding** (Atlas, Lore, Timeline, Relationships) and **Storytelling** (Write, Explore), with Home above both.
- Make the selected page more obvious and project switching easier to recognise.
- Keep search prominent; consolidate account actions so they do not distract from worldbuilding.
- On phones, preserve familiar bottom navigation and highlight More when one of its pages is open.
- Standardise page headings, spacing, supporting actions and focus states across existing screens.

## 2. Home and Atlas
- Give Home a balanced editorial overview with the project name, real content counts, recent lore and clear access to characters, history and maps. Include existing covers or banners where available, with the map preview as a supporting item rather than a dominant image.
- Keep Quick Capture and recent entries, and provide equally visible entry points for different kinds of storytellers without pretending unfinished writing features are available.
- Give Atlas larger previews, clear parent/child hierarchy, collapsible child lists and readable calibration labels.
- Keep Import and Create map easy to find, with only Create receiving the strongest visual emphasis.
- Wrap actions and world-selection fields cleanly on narrow screens; show honest loading and missing-image states.

## 3. Map workspace
- Clearly label **View / Edit** and the active layer while preserving task-specific tool filtering.
- Visually separate navigation, drawing tools, Spark and undo/redo without exposing irrelevant tools.
- Make active tool and layer states unmistakable; retain named tooltips.
- Separate lens controls from drawing controls, and stack/scroll them cleanly on phones.
- Add a labelled return-to-Atlas action without sacrificing the immersive map.
- Preserve all current layer, territory, heraldry and distance behaviour.

## 4. Lore browsing and editing
- Strengthen type, title and summary hierarchy; display existing covers or group banners where appropriate.
- Improve selected filter states and narrow-screen card layouts.
- Make formatting selection, keyboard focus and saved/saving/error states clearer without distracting from writing.

## Technical scope
- Presentation-only changes using existing shared controls and semantic theme tokens.
- Keep canonical lore, map coordinates, permissions and stored content unchanged; no schema migrations or new AI calls.
- Preserve unique page metadata and all existing routes.
- Keep unsupported Writing Studio/Explore capabilities honest; this refresh does not implement them.

## Verification
- Check signed-in navigation, project switching, search and theme switching.
- Open actual maps, change layers, switch View/Edit, and verify relevant tools remain available.
- Check lore filters and editing states without leaving test changes in the user’s world.
- Verify desktop and phone layouts, real images, keyboard focus and current automated tests for affected behaviour.

## Delivery order
Shared theme/navigation → Home/Atlas → map workspace → lore polish, with each stage checked before moving on.