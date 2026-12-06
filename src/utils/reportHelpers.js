/**
 * Shared helpers for subject classification, filtering, sorting, and AoI formatting
 * across ReportCardView, AoIReportView, and TeacherDashboard.
 */

export function isGeneralPaper(sub) {
  const n = (sub?.name || '').toLowerCase();
  const c = (sub?.code || '').toLowerCase();
  return n.includes('general paper') || n.includes('gp') || c === 's101' || c === 'gp';
}

export function isSubmath(sub) {
  const n = (sub?.name || '').toLowerCase();
  const c = (sub?.code || '').toLowerCase();
  return n.includes('submath') || n.includes('sub math') || n.includes('subsidiary math') || n.includes('subsidiary mathematics') || c === 's475' || c === 'submath';
}

export function isSubICT(sub) {
  const n = (sub?.name || '').toLowerCase();
  const c = (sub?.code || '').toLowerCase();
  return n.includes('sub ict') || n.includes('sub-ict') || n.includes('subsidiary ict') || c === 's843' || c === 's850';
}

export function isSubsidiarySubject(sub) {
  return Boolean(sub?.isSubsidiary) || isGeneralPaper(sub) || isSubmath(sub) || isSubICT(sub) || Boolean(sub?.name && sub.name.toLowerCase().includes('subsidiary'));
}

export function cleanSubjectTitle(name) {
  if (!name) return '';
  return name
    .replace(/\s*\((?:Principal\s+)?A-Level\)/gi, '')
    .replace(/\s*\((?:Principal\s+)?O-Level\)/gi, '')
    .replace(/\s*\(Primary\)/gi, '')
    .replace(/\s*\(A\s*level\)/gi, '')
    .replace(/\s*\(O\s*level\)/gi, '')
    .replace(/\s*\(PLE\)/gi, '')
    .replace(/\s*\(UCE\)/gi, '')
    .replace(/\s*\(UACE\)/gi, '')
    .replace(/\s*\(A-Level\s+GP\)/gi, '')
    .replace(/\s*\(A-Level\)/gi, '')
    .trim();
}

export function getStudentLevelFlags(studentClass, currentSchool) {
  const classNameLower = (studentClass?.name || '').toLowerCase();
  const isALevelStudent = studentClass?.level === 'A-Level' ||
    ['s.5', 's.6', 'senior 5', 'senior 6', 'a-level'].some(lvl => classNameLower.includes(lvl));

  const isPrimaryStudent = currentSchool?.levelType === 'PRIMARY' ||
    studentClass?.level === 'Primary' ||
    ['p.1', 'p.2', 'p.3', 'p.4', 'p.5', 'p.6', 'p.7', 'primary'].some(lvl => classNameLower.includes(lvl));

  const isOLevelStudent = !isALevelStudent && !isPrimaryStudent;
  return { isALevelStudent, isPrimaryStudent, isOLevelStudent };
}

export function getRelevantSubjectsForLevel(subjects = [], schoolId, { isPrimaryStudent, isALevelStudent, isOLevelStudent }) {
  return (subjects || [])
    .filter(sub => {
      if (sub.schoolId !== schoolId) return false;

      if (isPrimaryStudent) {
        return sub.category === 'Primary' || (!sub.category && !sub.isSubsidiary && !sub.code?.startsWith('P'));
      }
      if (isALevelStudent) {
        const isALvlCode = sub.code?.startsWith('P') || sub.code?.startsWith('S') || sub.code?.toLowerCase().startsWith('uace');
        return sub.category === 'A-Level' || sub.isSubsidiary || isALvlCode;
      }
      if (isOLevelStudent) {
        const isALvlCode = sub.code?.startsWith('P') || sub.code?.startsWith('S');
        const isExplicitALevel = sub.category === 'A-Level' || sub.isSubsidiary || isALvlCode;
        const isExplicitPrimary = sub.category === 'Primary';
        return !(isExplicitALevel || isExplicitPrimary);
      }
      return true;
    })
    .sort((a, b) => {
      if (isALevelStudent) {
        const isSubA = isSubsidiarySubject(a);
        const isSubB = isSubsidiarySubject(b);
        if (!isSubA && isSubB) return -1;
        if (isSubA && !isSubB) return 1;
        if (isSubA && isSubB) {
          if (isGeneralPaper(a)) return -1;
          if (isGeneralPaper(b)) return 1;
          if (isSubmath(a)) return -1;
          if (isSubmath(b)) return 1;
          if (isSubICT(a)) return -1;
          if (isSubICT(b)) return 1;
        }
        return (a.name || '').localeCompare(b.name || '');
      }
      if (isOLevelStudent) {
        const getSubjectRank = (sub) => {
          const nameLower = (sub.name || '').toLowerCase();
          const codeLower = (sub.code || '').toLowerCase();
          if (nameLower.includes('english') || codeLower === '112' || codeLower === 'eng') return 1;
          if (nameLower.includes('math') || codeLower === '456' || codeLower === 'mtc' || codeLower === 'mat') return 2;
          const isCompulsory = ['physics', 'chemistry', 'biology', 'geography', 'history'].some(k => nameLower.includes(k)) || sub.core === true;
          return isCompulsory ? 3 : 4;
        };
        const rankA = getSubjectRank(a);
        const rankB = getSubjectRank(b);
        if (rankA !== rankB) return rankA - rankB;
        return (a.name || '').localeCompare(b.name || '');
      }
      return 0;
    });
}

/**
 * Formats an AoI score onto the 3.0 scale (converting if originally entered on 100% scale).
 */
export function normalizeAoiTo3(rawVal, aoiIsOutOf3 = true) {
  if (rawVal === '' || rawVal === null || rawVal === undefined) return null;
  const num = Number(rawVal);
  if (isNaN(num)) return null;
  if (!aoiIsOutOf3 || num > 3) {
    return Math.round(((num / 100) * 3) * 100) / 100;
  }
  return Math.round(num * 100) / 100;
}
