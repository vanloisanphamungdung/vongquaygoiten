# Security Specification — Vòng Quay Gọi Tên

## 1. Data Invariants
- Every `TeacherProfile` document uses an unguessable or custom teacher profile ID (`^[a-zA-Z0-9_-]{6,64}$`) — no collection-wide `list` on `/teachers` is ever permitted so teacher lists cannot be scraped or enumerated.
- Every `ListChunk` and `SpinHistoryEntry` belongs to an existing parent `TeacherProfile` (`exists()` Master Gate) and matches `teacherId` in path and payload.
- Every array (`items`, `winners`) is strictly size-bounded (`items.size() <= 500`, `winners.size() <= 200`).
- Every string field enforces strict `.size()` bounds and ID regex validation.
- Server timestamps (`request.time`) are strictly enforced on `createdAt` and `updatedAt`; `createdAt` and `teacherId` are immutable after creation.

## 2. Adversarial "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. `list /teachers` — Collection-wide listing attempt to scrape teacher IDs -> DENIED (`allow list: if false`).
2. `create /teachers/abc` — Short/invalid teacher ID (< 6 chars) -> DENIED (`isValidTeacherId`).
3. `create /teachers/valid_teacher_1` with `{ ...valid, admin: true }` — Shadow ghost field injection -> DENIED (`hasOnly`).
4. `create /teachers/valid_teacher_1` with `{ ...valid, teacherId: "other_teacher" }` — Path/payload ID mismatch -> DENIED.
5. `create /teachers/valid_teacher_1` with `createdAt` forged by client instead of `request.time` -> DENIED.
6. `update /teachers/valid_teacher_1` modifying immutable `createdAt` or `teacherId` -> DENIED.
7. `update /teachers/valid_teacher_1` with oversized `displayName` (> 80 chars) -> DENIED.
8. `create /teachers/missing_teacher/chunks/0` when parent `/teachers/missing_teacher` does not exist -> DENIED (`exists()` Master Gate).
9. `create /teachers/valid_teacher_1/chunks/0` with `items.size() > 500` -> DENIED (Array bound).
10. `create /teachers/valid_teacher_1/chunks/0` with non-map element `items[0] = "raw"` -> DENIED (`items[0] is map`).
11. `create /teachers/valid_teacher_1/history/h1` with `winners.size() == 0` or `winners.size() > 200` -> DENIED.
12. `write /unknown_collection/doc1` — Any undeclared collection -> DENIED by default-deny catch-all.
