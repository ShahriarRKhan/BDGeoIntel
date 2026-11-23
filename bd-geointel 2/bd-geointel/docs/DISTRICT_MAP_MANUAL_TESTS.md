# District Map manual regression checks

Run the app with `npm run dev`, open the District Map, and use a desktop browser with the browser console visible.

## Fill and outline

- In Auto mode, verify fills are strongest at zoom 7 and decrease smoothly through zooms 8–11.
- Verify the fill opacity is exactly zero at zoom 12 and at the map maximum zoom (16); the active basemap should show without a district color overlay.
- In Low mode, verify the low fill remains until zoom 11 and is exactly zero at zoom 12 and above. Off remains unfilled at all zooms.
- Hover a district and verify the temporary tint and stronger outline clear on mouseout. Select a district and close/deselect it; verify its selected styling clears.
- At zoom 12+, verify division-colored outline swatches remain in the legend and district outlines stay visible on Open Street, ESRI Imagery, ESRI Topographic, and None.

## Popup

- Click a district near the center of Bangladesh at low zoom. Verify the compact popup is anchored at the clicked location, shows the full district and division names, and has a clear 32px Close button.
- Pan and zoom with the popup open. Verify it stays attached to the same geographic coordinate and does not move the map unexpectedly.
- Click a different district. Verify there is only one popup and its content and anchor move to the newly clicked district.
- Close using the button and Escape. Verify the popup and selected state both clear.
- Click near the map edge. Verify the popup remains readable and does not cover the top-left controls or cause a large pan.

## Zoom origin and camera movement

- Wheel-zoom at the map's four corners and center. Verify the geographic point under the pointer remains stationary within a few pixels and the map never recenters.
- Use touchpad pinch zoom, double-click zoom, and Leaflet +/- controls. Verify each zoom remains at its expected origin.
- Repeat the wheel and touchpad checks with a popup open.
- Open Filter the Map and scroll within its panel. Verify the panel scrolls without zooming the map; clicking the controls and legend must not activate map features.
- Search for a unique district and choose a district from the filter. Verify these intentional navigation actions still fit the selected district.

Confirm there are no application errors in the console and no visible flicker or lag while zooming.

## Upazila boundary mode

- Switch between District and Upazila. Confirm district mode still shows all 64 boundaries and its prior controls and popup continue to work.
- In Upazila mode, choose a district. Confirm the map fits that district, the district outline is emphasized, and only its upazilas are requested and drawn. Confirm the Upazila dropdown is disabled while All districts is selected and becomes enabled for a selected district.
- Select an upazila from the dependent dropdown and then by clicking its polygon. Confirm the selected name, district, division, popup, dropdown, and `boundary`, `district`, and `upazila` URL parameters agree.
- Reload a shared URL with all three parameters. Confirm the selected district/upazila, popup, and map extent restore. Change the boundary mode and fill mode, reload, and confirm the preferences persist.
- With All districts selected, use **Load all upazilas**. Confirm the loading status appears, all available polygons render after completion, and the header reports the actual 568-feature source count. Do not load the national set merely by switching modes.
- At zoom 9 and below, confirm the simplified district shard is used. Zoom to 10 or above and confirm the full-detail shard loads once without moving the camera; zoom out and verify the simplified shard is reused.
- Verify upazila fill reaches exactly zero at zoom 12+, outlines remain visible, and the district outline remains heavier than upazila outlines on Open Street, ESRI Imagery, ESRI Topographic, and None.
- Confirm label collision handling, selected-district labels from zoom 9, all-district labels from zoom 10, and hidden upazila labels at zoom 12+. The data source has no Bangla names, so no Bangla labels should be displayed.
- Use **View district** from an upazila popup and **View upazilas** from a district popup. Confirm each action changes modes and preserves the appropriate parent selection.
- In a narrow/mobile viewport, verify controls remain reachable and scrollable, the dependent selectors fit, the legend does not cover map controls, and map pan/zoom remains responsive with one selected district's data and with all 568 polygons loaded.
- With a popup open, pan and wheel/pinch zoom at the four corners and map center. Confirm the popup remains attached to its coordinate and the geographic point under the cursor remains steady.
- Select **Reset Map** and verify boundary mode, filters, district/upazila selection, popup, all-upazila load request, and view return to the initial District Map extent.

If data is refreshed, run `npm run boundaries:upazila` and `npm run validate:sources`; the generator must report zero orphan district codes and zero district-name mismatches. It also reports the source's duplicated code `302918` without dropping either feature.
