import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import App from '../App';
import { PrintSheetView } from '../components/PrintSheetView';
import { solveTimetable } from '../engine/solver';
import { createDefaultSchoolProject, createSmallDemoProject } from '../utils/samplePresets';

describe('App SSR render check', () => {
  it('renders App without throwing', () => {
    const html = renderToString(<App />);
    expect(html).toContain('Lighthouse International School');
    expect(html).toContain('M6');
    expect(html).toContain('H12');
    expect(html).toContain('Manual');
  });

  it('renders PrintSheetView for all classes, teachers, and classrooms', () => {
    const proj = createSmallDemoProject();
    const solved = solveTimetable(proj, { mode: 'test' });
    const full = { ...proj, cards: solved.cards };

    const classHtml = renderToString(<PrintSheetView project={full} target="classes" />);
    expect((classHtml.match(/class="print-page"/g) ?? []).length).toBe(full.classes.length);

    const teacherHtml = renderToString(<PrintSheetView project={full} target="teachers" />);
    expect((teacherHtml.match(/class="print-page"/g) ?? []).length).toBe(full.teachers.length);

    const roomHtml = renderToString(<PrintSheetView project={full} target="classrooms" />);
    expect((roomHtml.match(/class="print-page"/g) ?? []).length).toBe(full.classrooms.length);

    const defProj = createDefaultSchoolProject();
    const defClassPrint = renderToString(<PrintSheetView project={defProj} target="classes" />);
    expect(defClassPrint).toContain('LTE');
    expect(defClassPrint).toContain('CA');
  });
});
