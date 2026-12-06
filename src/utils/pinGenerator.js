const WEAK_PINS = new Set([
  '1234', '4321', '0000', '1111', '2222', '3333',
  '4444', '5555', '6666', '7777', '8888', '9999'
]);

function getRandomInt(min, max) {
  const range = max - min + 1;
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    globalThis.crypto.getRandomValues(arr);
    return min + (arr[0] % range);
  }
  return min + Math.floor(Math.random() * range);
}

/**
 * Normalizes a list or Set of student records / PIN strings into a Set of used PINs.
 */
export function collectUsedPins(existingStudentsOrPins = []) {
  const used = new Set();
  for (const item of existingStudentsOrPins) {
    const pin = typeof item === 'string' ? item : item?.parentPin;
    if (pin !== undefined && pin !== null && String(pin).trim() !== '') {
      used.add(String(pin).trim());
    }
  }
  return used;
}

export function isWeakOrMissingPin(pin) {
  const clean = pin === undefined || pin === null ? '' : String(pin).trim();
  return !clean || WEAK_PINS.has(clean);
}

/**
 * Generates a unique random numeric Parent Portal PIN (4 digits by default,
 * expanding to 5 digits only if the 4-digit space is saturated).
 */
export function generateUniqueParentPin(existingStudentsOrPins = []) {
  const used = existingStudentsOrPins instanceof Set
    ? existingStudentsOrPins
    : collectUsedPins(existingStudentsOrPins);

  for (let attempt = 0; attempt < 500; attempt++) {
    const candidate = String(getRandomInt(1000, 9999));
    if (!WEAK_PINS.has(candidate) && !used.has(candidate)) {
      return candidate;
    }
  }

  for (let attempt = 0; attempt < 500; attempt++) {
    const candidate = String(getRandomInt(10000, 99999));
    if (!used.has(candidate)) {
      return candidate;
    }
  }

  return String(getRandomInt(100000, 999999));
}

/**
 * Ensures every student in a list has a non-weak, unique random parentPin.
 * Preserves existing valid unique PINs; replaces only missing, weak ('1234', etc.),
 * or duplicate PINs.
 */
export function ensureUniqueStudentPins(studentsList = []) {
  const used = new Set();
  const updatedStudents = [];

  const nextStudents = studentsList.map(student => {
    const rawPin = student?.parentPin === undefined || student?.parentPin === null
      ? ''
      : String(student.parentPin).trim();

    if (!isWeakOrMissingPin(rawPin) && !used.has(rawPin)) {
      used.add(rawPin);
      return student;
    }

    const uniquePin = generateUniqueParentPin(used);
    used.add(uniquePin);
    const updated = { ...student, parentPin: uniquePin };
    updatedStudents.push(updated);
    return updated;
  });

  return { students: nextStudents, updatedStudents };
}
