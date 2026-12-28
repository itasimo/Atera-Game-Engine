// Settings of the whole game, the same in all its levels. What belongs to one level (sky, sun, camera, …) is in the settings of the level.
export const WORLD = { render: {}, loading: { screen: '', seconds: 1 }, intro: '', scripts: [] };
/** The world of a project. In older ones the drawing settings were in each level. */
export const worldOf = project => { const w = project.world || {}; return { ...WORLD, ...w, render: { ...project.settings?.render, ...w.render }, loading: { ...WORLD.loading, ...w.loading } }; };
/** Bring an open project to this form. */
export function migrate(project) { if (!project.world) { project.world = { render: { ...project.settings?.render } }; } for (const s of [project.settings, ...(project.levels || []).map(l => l.data?.settings)]) if (s) delete s.render; return project; }
