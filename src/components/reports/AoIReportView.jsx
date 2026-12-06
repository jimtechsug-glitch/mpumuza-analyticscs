import React, { useRef, useState, useLayoutEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { exportElementToPDF } from '../../utils/pdfExport';
import { calculateNCDCContinuousAssessment, getOLevelNewCurriculumGrade } from '../../utils/unebGrading';
import {
  cleanSubjectTitle,
  getRelevantSubjectsForLevel,
  getStudentLevelFlags,
  normalizeAoiTo3,
} from '../../utils/reportHelpers';
import A4ViewportScaler from './A4ViewportScaler';
import { Printer, Download, ArrowLeft, User, MessageCircle } from 'lucide-react';

export default function AoIReportView({ studentId, onBack, isBatchMode = false }) {
  const { currentSchool, students, classes, subjects, marks, users } = useAuth();

  if (!currentSchool) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center text-slate-400">
          <div className="w-8 h-8 border-4 border-emerald-400 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
          <p className="text-sm">Loading…</p>
        </div>
      </div>
    );
  }

  const printRef = useRef(null);
  const innerRef = useRef(null);
  const [isExporting, setIsExporting] = useState(false);
  const [contentScale, setContentScale] = useState(1);

  const A4_W = 794;
  const A4_H = 1123;

  const student = students.find(s => s.id === studentId);
  const studentClass = classes.find(c => c.id === student?.classId);

  if (!student) {
    return (
      <div className="p-8 text-center text-slate-300 bg-slate-900 rounded-2xl">
        <p>Student record not found.</p>
        <button onClick={onBack} className="mt-4 px-4 py-2 bg-slate-800 text-white rounded-xl">Go Back</button>
      </div>
    );
  }

  const schoolTeachers = (users || []).filter(u => u.schoolId === currentSchool.id && u.role === 'TEACHER');
  const getTeacherForSubject = (subjectId) =>
    schoolTeachers.find(t => Array.isArray(t.assignedSubjects) && t.assignedSubjects.includes(subjectId)) || null;

  const levelFlags = getStudentLevelFlags(studentClass, currentSchool);
  const { isALevelStudent, isPrimaryStudent } = levelFlags;
  const relevantSubjects = getRelevantSubjectsForLevel(subjects, currentSchool.id, levelFlags);
  const studentMarks = marks.filter(m => m.studentId === student.id);

  const allSubjectRows = relevantSubjects.map(sub => {
    const markRec = studentMarks.find(m => m.subjectId === sub.id) || {};
    const rawAois = [markRec.aoi1, markRec.aoi2, markRec.aoi3];
    const hasAnyRawAoi = rawAois.some(v => v !== '' && v !== undefined && v !== null);
    const aoiIsOutOf3 = markRec.aoiScaleMode !== '100' &&
      rawAois.every(v => v === '' || v === null || v === undefined || Number(v) <= 3);

    const aoi1 = normalizeAoiTo3(markRec.aoi1, aoiIsOutOf3);
    const aoi2 = normalizeAoiTo3(markRec.aoi2, aoiIsOutOf3);
    const aoi3 = normalizeAoiTo3(markRec.aoi3, aoiIsOutOf3);

    const validAois = [aoi1, aoi2, aoi3].filter(v => v !== null);
    const ncdc = calculateNCDCContinuousAssessment(validAois, null, true);
    const avgOutOf3 = ncdc.aoiAverageOutOf3;
    const formative20 = ncdc.formative20Score;
    const gradeObj = ncdc.formativeAveragePercentage !== null
      ? getOLevelNewCurriculumGrade(ncdc.formativeAveragePercentage)
      : { grade: '-', descriptor: 'Pending', remark: 'Pending' };

    return {
      subject: sub,
      hasAnyAoi: validAois.length > 0 || hasAnyRawAoi,
      aoi1,
      aoi2,
      aoi3,
      avgOutOf3,
      formative20,
      grade: gradeObj.grade,
      descriptor: gradeObj.descriptor,
      teacherComment: markRec.comment || '',
    };
  });

  // Prefer subjects with AoI scores recorded; if none yet, show all level subjects so teachers/admins see pending rows
  const hasAnyAoiScores = allSubjectRows.some(r => r.hasAnyAoi);
  const subjectRows = hasAnyAoiScores
    ? allSubjectRows.filter(r => r.hasAnyAoi)
    : allSubjectRows;

  const assessedRows = allSubjectRows.filter(r => r.avgOutOf3 !== null);
  const overallAoiAvg3 = assessedRows.length > 0
    ? (assessedRows.reduce((sum, r) => sum + r.avgOutOf3, 0) / assessedRows.length)
    : 0;
  const overallFormative20 = assessedRows.length > 0
    ? (assessedRows.reduce((sum, r) => sum + (r.formative20 || 0), 0) / assessedRows.length)
    : 0;
  const overallGradeObj = assessedRows.length > 0
    ? getOLevelNewCurriculumGrade((overallAoiAvg3 / 3) * 100)
    : { grade: '-', descriptor: 'Pending' };

  useLayoutEffect(() => {
    if (!innerRef.current) return;
    const measure = () => {
      const el = innerRef.current;
      if (!el) return;
      const prevTransform = el.style.transform;
      el.style.transform = 'scale(1)';
      const naturalH = el.scrollHeight;
      el.style.transform = prevTransform;
      const scale = naturalH > A4_H ? (A4_H - 4) / naturalH : 1;
      setContentScale(Math.max(0.55, Math.min(1, scale)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(innerRef.current);
    return () => ro.disconnect();
  }, [studentId, subjectRows.length]);

  const handlePrint = () => window.print();

  const handleExportPDF = async () => {
    if (!printRef.current || isExporting) return;
    setIsExporting(true);
    try {
      const safeName = (student.name || 'Student').replace(/\s+/g, '_');
      await exportElementToPDF(printRef.current, `${safeName}_AoI_Report.pdf`);
    } catch (err) {
      console.error('AoI PDF Export Error:', err);
      alert('Failed to generate AoI PDF. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleShareWhatsApp = () => {
    const parentPhone = (student.parentPhone || '').replace(/[^0-9+]/g, '');
    const schoolName = currentSchool?.name || 'Mpumuza Analytics';
    const text = `*${schoolName}*\n━━━━━━━━━━━━━━━━━\nDear Parent/Guardian,\nActivities of Integration (AoI 1–3) Continuous Assessment Report for *${student.name}* (LIN: ${student.lin}) is ready.\n\n📊 *AoI Avg:* ${assessedRows.length > 0 ? `${overallAoiAvg3.toFixed(2)} / 3.00` : 'Pending'}\n🎯 *Formative (20%):* ${assessedRows.length > 0 ? `${overallFormative20.toFixed(1)} / 20 (${overallGradeObj.grade})` : 'Pending'}\n🔑 *Parent Portal PIN:* ${student.parentPin || 'Not Set'}`;
    const encoded = encodeURIComponent(text);
    window.open(parentPhone ? `https://wa.me/${parentPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-4 flex flex-col items-center">

      {/* Screen-Only Action Bar */}
      {!isBatchMode && (
        <div className="w-full max-w-[794px] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 bg-slate-900 border border-slate-800 p-3 rounded-2xl shadow-lg print:hidden">
          <div className="flex items-center gap-2.5">
            <button
              onClick={onBack}
              className="flex items-center space-x-1.5 text-slate-300 hover:text-white px-3 py-1.5 bg-slate-800 hover:bg-slate-700 rounded-xl text-xs font-semibold transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
            <span className="text-xs font-bold text-emerald-400 px-2 py-1 bg-emerald-950/60 border border-emerald-700/50 rounded-lg">
              AoI 1–3 Continuous Assessment Report
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleShareWhatsApp}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-xl shadow transition-all flex items-center space-x-1.5 text-xs active:scale-95"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </button>
            <button
              onClick={handlePrint}
              className="bg-white text-slate-950 font-bold px-3.5 py-1.5 rounded-xl shadow hover:bg-slate-100 transition-all flex items-center space-x-1.5 text-xs active:scale-95"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
            <button
              onClick={handleExportPDF}
              disabled={isExporting}
              className="bg-gradient-to-r from-emerald-600 to-teal-500 text-slate-950 font-bold px-4 py-1.5 rounded-xl shadow-md hover:from-emerald-400 hover:to-teal-400 transition-all flex items-center space-x-1.5 text-xs disabled:opacity-50 active:scale-95"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExporting ? 'Generating PDF...' : 'Download PDF'}</span>
            </button>
          </div>
        </div>
      )}

      {/* A4 Sheet */}
      <A4ViewportScaler a4Width={A4_W} a4Height={A4_H}>
        <div
          ref={printRef}
          className="print-container"
          style={{
            position: 'relative',
            width: `${A4_W}px`,
            height: `${A4_H}px`,
            overflow: 'hidden',
            backgroundColor: '#ffffff',
            borderRadius: '16px',
            boxShadow: '0 25px 50px -12px rgba(0,0,0,0.4)',
            border: '1px solid #cbd5e1',
            boxSizing: 'border-box',
            flexShrink: 0,
          }}
        >
          <div
            ref={innerRef}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: `${A4_W}px`,
              transformOrigin: 'top left',
              transform: `scale(${contentScale})`,
              zIndex: 1,
            }}
          >
            {/* Watermark */}
            <div
              style={{
                position: 'absolute',
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                width: '420px',
                height: '420px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'none',
                userSelect: 'none',
                zIndex: 25,
                opacity: 0.12,
                mixBlendMode: 'multiply',
                overflow: 'hidden',
              }}
            >
              <img
                src={currentSchool?.badgeUrl || 'https://images.unsplash.com/photo-1546410531-bb4caa6b424d?auto=format&fit=crop&w=200&q=80'}
                crossOrigin="anonymous"
                alt=""
                style={{ width: '100%', height: '100%', objectFit: 'contain', filter: 'grayscale(0.15)', pointerEvents: 'none' }}
              />
            </div>

            <div style={{ padding: '18px 22px' }} className="space-y-2.5 text-slate-900">

              {/* School Header */}
              <div style={{ borderBottom: '2.5px solid #0859d3cb', paddingBottom: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '14px' }}>
                  <div style={{ width: '82px', height: '82px', borderRadius: '12px', backgroundColor: '#f0fdf4', border: '2px solid rgba(217, 119, 6, 0.3)', padding: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <img
                      src={currentSchool?.badgeUrl || 'https://images.unsplash.com/photo-1546410531-bb4caa6b424d?auto=format&fit=crop&w=200&q=80'}
                      crossOrigin="anonymous"
                      alt="School Badge"
                      style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '8px' }}
                      onError={(e) => { e.target.src = 'https://images.unsplash.com/photo-1546410531-bb4caa6b424d?auto=format&fit=crop&w=200&q=80'; }}
                    />
                  </div>

                  <div style={{ textAlign: 'center', flex: '1 1 0%' }}>
                    <h1 style={{ fontSize: '22px', fontWeight: 900, textTransform: 'uppercase', color: '#093499ff', margin: 0, letterSpacing: '-0.02em' }}>
                      {currentSchool?.name}
                    </h1>
                    <p style={{ fontSize: '13px', fontWeight: 700, fontStyle: 'italic', color: '#166534', marginTop: '2px', marginBottom: '2px' }}>
                      "{currentSchool?.motto || 'Education for Light, Faith and Character'}"
                    </p>
                    <p style={{ fontSize: '11.5px', color: '#475569', margin: 0, fontWeight: 600 }}>
                      {currentSchool?.address} &bull; Tel: {currentSchool?.contactPhone}
                    </p>
                    <div style={{ marginTop: '5px', display: 'inline-block', backgroundColor: '#0f172a', color: '#4ade80', fontWeight: 800, padding: '3px 14px', borderRadius: '9999px', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', border: '1px solid rgba(245, 158, 11, 0.4)' }}>
                      ACTIVITIES OF INTEGRATION (AoI 1–3) REPORT - 2026
                    </div>
                  </div>

                  <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <div style={{ width: '74px', height: '88px', borderRadius: '8px', border: '2px solid #cbd5e1', backgroundColor: '#f1f5f9', padding: '2px', overflow: 'hidden', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                      {student.photoUrl || student.passportPhoto ? (
                        <img
                          src={student.photoUrl || student.passportPhoto}
                          crossOrigin="anonymous"
                          alt={student.name}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '6px' }}
                        />
                      ) : (
                        <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f1f5f9', color: '#94a3b8' }}>
                          <User style={{ width: '32px', height: '32px', color: '#cbd5e1' }} />
                          <span style={{ fontSize: '8px', fontWeight: 900, textTransform: 'uppercase', color: '#94a3b8', letterSpacing: '0.05em' }}>PASSPORT</span>
                        </div>
                      )}
                    </div>
                    <span style={{ fontSize: '9.5px', fontWeight: 900, color: '#92400e', textTransform: 'uppercase', marginTop: '3px' }}>
                      {isALevelStudent ? 'A-LEVEL' : isPrimaryStudent ? 'PLE PRIMARY' : 'NLSC O-LEVEL'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Student Particulars Bar */}
              <div
                style={{
                  backgroundColor: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  borderRadius: '10px',
                  padding: '8px 12px',
                  display: 'grid',
                  gridTemplateColumns: '3fr 1.2fr 1.1fr 0.9fr 0.7fr',
                  gap: '6px',
                  alignItems: 'start',
                }}
              >
                <div>
                  <span style={{ color: '#64748b', display: 'block', textTransform: 'uppercase', fontWeight: 700, fontSize: '9.5px' }}>Student's Name</span>
                  <span style={{ fontWeight: 900, textTransform: 'uppercase', color: '#0f172a', fontSize: '16px', display: 'block', lineHeight: '1.2', letterSpacing: '0.02em', wordBreak: 'break-word' }}>
                    {(student.name || '').toUpperCase()}
                  </span>
                </div>
                <div>
                  <span style={{ color: '#64748b', display: 'block', textTransform: 'uppercase', fontWeight: 700, fontSize: '9.5px' }}>LIN / Reg No.</span>
                  <span style={{ fontWeight: 700, fontFamily: 'monospace', color: '#92400e', fontSize: '12.5px', display: 'block' }}>{student.lin || 'N/A'}</span>
                </div>
                <div>
                  <span style={{ color: '#64748b', display: 'block', textTransform: 'uppercase', fontWeight: 700, fontSize: '9.5px' }}>Class</span>
                  <span style={{ fontWeight: 700, color: '#0f172a', fontSize: '12.5px', display: 'block' }}>{studentClass?.name || 'Class'} ({student.stream})</span>
                </div>
                <div>
                  <span style={{ color: '#64748b', display: 'block', textTransform: 'uppercase', fontWeight: 700, fontSize: '9.5px' }}>Term</span>
                  <span style={{ fontWeight: 800, color: '#78350f', fontSize: '12.5px', display: 'block' }}>Term 1 (AoI)</span>
                </div>
                <div>
                  <span style={{ color: '#64748b', display: 'block', textTransform: 'uppercase', fontWeight: 700, fontSize: '9.5px' }}>Year</span>
                  <span style={{ fontWeight: 800, color: '#0f172a', fontSize: '12.5px', display: 'block' }}>2026</span>
                </div>
              </div>

              {/* AoI 1 - AoI 3 Breakdown Table */}
              <div style={{ width: '100%' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', border: '1.5px solid #0f172a', fontSize: '12px' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#0f172a', color: '#ffffff', textTransform: 'uppercase' }}>
                      <th style={{ border: '1px solid #1e3a8a', padding: '6px 10px', textAlign: 'left', fontSize: '13.5px', width: '190px', fontFamily: "'Cambria Math', Cambria, Georgia, serif", letterSpacing: '0.02em' }}>
                        SUBJECT
                      </th>
                      <th style={{ border: '1px solid #1e3a8a', padding: '6px 6px', textAlign: 'center', fontSize: '11px', width: '58px', backgroundColor: '#064e3b', color: '#6ee7b7' }}>
                        AoI 1<br /><span style={{ fontSize: '9.5px', fontWeight: 600 }}>(/3.0)</span>
                      </th>
                      <th style={{ border: '1px solid #1e3a8a', padding: '6px 6px', textAlign: 'center', fontSize: '11px', width: '58px', backgroundColor: '#064e3b', color: '#6ee7b7' }}>
                        AoI 2<br /><span style={{ fontSize: '9.5px', fontWeight: 600 }}>(/3.0)</span>
                      </th>
                      <th style={{ border: '1px solid #1e3a8a', padding: '6px 6px', textAlign: 'center', fontSize: '11px', width: '58px', backgroundColor: '#064e3b', color: '#6ee7b7' }}>
                        AoI 3<br /><span style={{ fontSize: '9.5px', fontWeight: 600 }}>(/3.0)</span>
                      </th>
                      <th style={{ border: '1px solid #1e3a8a', padding: '6px 6px', textAlign: 'center', fontSize: '11px', width: '64px', backgroundColor: '#1e1b4b', color: '#c7d2fe' }}>
                        Avg<br /><span style={{ fontSize: '9.5px', fontWeight: 600 }}>(/3.0)</span>
                      </th>
                      <th style={{ border: '1px solid #1e3a8a', padding: '6px 6px', textAlign: 'center', fontSize: '11px', width: '66px', backgroundColor: '#1e293b', color: '#fcd34d' }}>
                        CA<br /><span style={{ fontSize: '9.5px', fontWeight: 600 }}>(20%)</span>
                      </th>
                      <th style={{ border: '1px solid #1e3a8a', padding: '6px 6px', textAlign: 'center', fontSize: '11.5px', width: '54px' }}>
                        Grade
                      </th>
                      <th style={{ border: '1px solid #1e3a8a', padding: '6px 10px', textAlign: 'left', fontSize: '11.5px', width: '105px' }}>
                        Descriptor
                      </th>
                      <th style={{ border: '1px solid #1e3a8a', padding: '6px 10px', textAlign: 'left', fontSize: '11.5px', width: '110px' }}>
                        Teacher
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {subjectRows.length === 0 ? (
                      <tr>
                        <td colSpan={9} style={{ border: '1px solid #1e3a8a', padding: '18px', textAlign: 'center', color: '#64748b', fontStyle: 'italic' }}>
                          No Activities of Integration (AoI 1–3) scores recorded for this student yet.
                        </td>
                      </tr>
                    ) : (
                      subjectRows.map((row, idx) => {
                        const teacher = getTeacherForSubject(row.subject.id);
                        return (
                          <tr key={row.subject.id} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                            <td style={{ border: '1px solid #1e3a8a', padding: '5px 8px', fontWeight: 700, color: '#0f172a', fontSize: '14px', lineHeight: '1.25', fontFamily: "'Cambria Math', Cambria, Georgia, serif" }}>
                              {cleanSubjectTitle(row.subject.name)}
                            </td>
                            <td style={{ border: '1px solid #1e3a8a', padding: '4px 6px', textAlign: 'center', fontFamily: 'monospace', fontWeight: 700, fontSize: '12.5px', color: '#0f172a' }}>
                              {row.aoi1 !== null ? row.aoi1.toFixed(1) : '-'}
                            </td>
                            <td style={{ border: '1px solid #1e3a8a', padding: '4px 6px', textAlign: 'center', fontFamily: 'monospace', fontWeight: 700, fontSize: '12.5px', color: '#0f172a' }}>
                              {row.aoi2 !== null ? row.aoi2.toFixed(1) : '-'}
                            </td>
                            <td style={{ border: '1px solid #1e3a8a', padding: '4px 6px', textAlign: 'center', fontFamily: 'monospace', fontWeight: 700, fontSize: '12.5px', color: '#0f172a' }}>
                              {row.aoi3 !== null ? row.aoi3.toFixed(1) : '-'}
                            </td>
                            <td style={{ border: '1px solid #1e3a8a', padding: '4px 6px', textAlign: 'center', fontFamily: 'monospace', fontWeight: 900, fontSize: '12.5px', color: '#312e81', backgroundColor: '#eef2ff' }}>
                              {row.avgOutOf3 !== null ? row.avgOutOf3.toFixed(2) : '-'}
                            </td>
                            <td style={{ border: '1px solid #1e3a8a', padding: '4px 6px', textAlign: 'center', fontWeight: 900, fontSize: '12.5px', color: '#065f46', backgroundColor: '#ecfdf5' }}>
                              {row.formative20 !== null ? `${row.formative20.toFixed(1)}` : '-'}
                            </td>
                            <td style={{ border: '1px solid #1e3a8a', padding: '4px 6px', textAlign: 'center' }}>
                              <span
                                style={{
                                  padding: '2px 7px',
                                  borderRadius: '4px',
                                  fontWeight: 900,
                                  fontSize: '12.5px',
                                  display: 'inline-block',
                                  backgroundColor:
                                    row.grade === 'A' ? '#d1fae5' :
                                    row.grade === 'B' ? '#dbeafe' :
                                    row.grade === 'C' ? '#ccfbf1' :
                                    row.grade === 'D' ? '#fef3c7' :
                                    row.grade === 'E' ? '#ffe4e6' : '#f1f5f9',
                                  color:
                                    row.grade === 'A' ? '#065f46' :
                                    row.grade === 'B' ? '#1e40af' :
                                    row.grade === 'C' ? '#0f766e' :
                                    row.grade === 'D' ? '#92400e' :
                                    row.grade === 'E' ? '#9f1239' : '#64748b',
                                }}
                              >
                                {row.grade}
                              </span>
                            </td>
                            <td style={{ border: '1px solid #1e3a8a', padding: '4px 10px', color: '#1e293b', fontSize: '11.5px', fontWeight: 600 }}>
                              {row.descriptor}
                            </td>
                            <td style={{ border: '1px solid #1e3a8a', padding: '4px 10px', color: '#334155', fontSize: '11.5px' }}>
                              {teacher ? (
                                <span style={{ fontWeight: 700, color: '#0f172a', display: 'block', fontSize: '11.5px' }}>{teacher.name}</span>
                              ) : (
                                <span style={{ color: '#94a3b8' }}>—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* AoI Summary KPI Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px', width: '100%' }}>
                <div style={{ backgroundColor: '#f0fdf4', border: '1px solid rgba(5, 150, 105, 0.35)', padding: '6px 8px', borderRadius: '8px', textAlign: 'center' }}>
                  <span style={{ fontSize: '9.5px', fontWeight: 800, textTransform: 'uppercase', color: '#065f46', display: 'block' }}>
                    SUBJECTS ASSESSED (AoI)
                  </span>
                  <div style={{ fontSize: '15px', fontWeight: 900, color: '#064e3b', marginTop: '1px' }}>
                    {assessedRows.length} / {allSubjectRows.length}
                  </div>
                </div>

                <div style={{ backgroundColor: '#0f172a', color: '#ffffff', padding: '6px 8px', borderRadius: '8px', textAlign: 'center' }}>
                  <span style={{ fontSize: '9.5px', fontWeight: 800, textTransform: 'uppercase', color: '#4ade80', display: 'block' }}>
                    OVERALL AoI AVERAGE (3.0)
                  </span>
                  <div style={{ fontSize: '15px', fontWeight: 900, color: '#ffffff', marginTop: '1px' }}>
                    {assessedRows.length > 0 ? `${overallAoiAvg3.toFixed(2)} / 3.00` : 'Pending'}
                  </div>
                </div>

                <div style={{ backgroundColor: '#ecfdf5', border: '1px solid rgba(5, 150, 105, 0.35)', padding: '6px 8px', borderRadius: '8px', textAlign: 'center' }}>
                  <span style={{ fontSize: '9.5px', fontWeight: 800, textTransform: 'uppercase', color: '#065f46', display: 'block' }}>
                    FORMATIVE STANDING (20% CA)
                  </span>
                  <div style={{ fontSize: '13px', fontWeight: 900, color: '#064e3b', marginTop: '1px' }}>
                    {assessedRows.length > 0 ? `${overallFormative20.toFixed(1)} / 20 · Grade ${overallGradeObj.grade}` : 'Pending'}
                  </div>
                </div>
              </div>

              {/* AoI Rubric Reference Guide */}
              <div style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '7px 10px', fontSize: '10px', color: '#334155' }}>
                <span style={{ fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', display: 'block', marginBottom: '3px', fontSize: '11.5px' }}>
                  NCDC Activities of Integration (AoI) 3.0 Scoring Rubric &amp; UNEB 20% CA Guide:
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: '4px', fontFamily: 'calibri', fontSize: '11px' }}>
                  <div style={{ backgroundColor: '#ffffff', padding: '3px 6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}>
                    <strong style={{ color: '#047857' }}>A (2.40–3.00)</strong><br />Exceptional
                  </div>
                  <div style={{ backgroundColor: '#ffffff', padding: '3px 6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}>
                    <strong style={{ color: '#1d4ed8' }}>B (2.10–2.39)</strong><br />Outstanding
                  </div>
                  <div style={{ backgroundColor: '#ffffff', padding: '3px 6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}>
                    <strong style={{ color: '#0f766e' }}>C (1.80–2.09)</strong><br />Satisfactory
                  </div>
                  <div style={{ backgroundColor: '#ffffff', padding: '3px 6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}>
                    <strong style={{ color: '#92400e' }}>D (1.50–1.79)</strong><br />Basic
                  </div>
                  <div style={{ backgroundColor: '#ffffff', padding: '3px 6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}>
                    <strong style={{ color: '#be123c' }}>E (0.00–1.49)</strong><br />Elementary
                  </div>
                </div>
              </div>

              {/* Remarks & Signatures */}
              <div style={{ border: '1px solid #cbd5e1', borderRadius: '10px', padding: '9px 12px', backgroundColor: '#f8fafc', fontSize: '13px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '10px', marginBottom: '8px' }}>
                  <div>
                    <span style={{ fontWeight: 700, color: '#0f172a', textTransform: 'uppercase', display: 'block', marginBottom: '3px', fontSize: '12px' }}>Class Teacher's AoI Remark:</span>
                    <p style={{ padding: '6px 8px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '6px', fontStyle: 'italic', color: '#1e293b', lineHeight: 1.35, margin: 0, fontSize: '12px' }}>
                      "{student.classTeacherRemark || `${student.name} demonstrates steady competency growth across practical Activities of Integration.`}"
                    </p>
                  </div>

                  <div>
                    <span style={{ fontWeight: 700, color: '#0f172a', textTransform: 'uppercase', display: 'block', marginBottom: '3px', fontSize: '12px' }}>DOS / Head Teacher's Note:</span>
                    <p style={{ padding: '6px 8px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '6px', fontStyle: 'italic', color: '#1e293b', lineHeight: 1.35, margin: 0, fontSize: '12px' }}>
                      "{student.headTeacherRemark || 'Continuous Assessment (AoI 1–3) contributes 20% toward final UNEB certification.'}"
                    </p>
                  </div>
                </div>

                <div style={{ paddingTop: '8px', borderTop: '1px solid #e2e8f0', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '12px', alignItems: 'flex-end' }}>
                  <div>
                    <span style={{ fontSize: '9.5px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', display: 'block' }}>Director of Studies</span>
                    <div style={{ fontSize: '12px', fontWeight: 800, color: '#0f172a', borderBottom: '1px dashed #94a3b8', paddingBottom: '2px', display: 'inline-block' }}>
                      {currentSchool?.dosSignature || currentSchool?.dosName || 'Director of Studies (DOS)'}
                    </div>
                  </div>
                  <div style={{ textAlign: 'center' }}>
                    <span style={{ fontSize: '9.5px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', display: 'block' }}>Head Teacher Stamp</span>
                    <div style={{ fontSize: '12px', fontWeight: 800, color: '#78350f', borderBottom: '1px dashed #94a3b8', paddingBottom: '2px', display: 'inline-block' }}>
                      {currentSchool?.headTeacherSignature || currentSchool?.headTeacher || 'Head Teacher'}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <span style={{ fontSize: '9.5px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', display: 'block' }}>Next Term Begins</span>
                    <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '12px' }}>
                      {currentSchool?.nextTermBegins || currentSchool?.nextTermDate || 'Monday, 14th September 2026'}
                    </div>
                  </div>
                </div>
              </div>

            </div>
          </div>
        </div>
      </A4ViewportScaler>
    </div>
  );
}
