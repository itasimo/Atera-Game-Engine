// Settings of the whole game, the same in all its levels. What belongs to one level (sky, sun, camera, …) is in the settings of the level.
export const WORLD = { render: {}, loading: { screen: '', seconds: 1 }, intro: '', scripts: [] };
/** The world of a project. In older ones the drawing settings were in each level. */
export const worldOf = project => { const w = project.world || {}; return { ...WORLD, ...w, render: { ...project.settings?.render, ...w.render }, loading: { ...WORLD.loading, ...w.loading } }; };
/** The version of the project files. Raise it when an old Atera could not read, or would spoil, a new project, and add to STEPS how the old ones become new. */
export const FORMAT = 1;
/** STEPS[n] turns a project of format n into one of format n + 1. Files from before there was a number are format 0. */
const STEPS = [p => p];
/** Why this project cannot be opened, or '' when it can. */
export const tooNew = p => Number(p?.format) > FORMAT ? `This project was made with a newer Atera (its format is ${p.format}, this one reads up to ${FORMAT}): update Atera to open it` : '';
/** Bring an open project to the form of today. */
export function migrate(project) {
  const why = tooNew(project); if (why) throw new Error(why); for (let n = Math.max(0, Math.floor(Number(project.format) || 0)); n < FORMAT; n++) STEPS[n](project); project.format = FORMAT;
  if (!project.world) { project.world = { render: { ...project.settings?.render } }; } for (const s of [project.settings, ...(project.levels || []).map(l => l.data?.settings)]) if (s) delete s.render; return project; }
