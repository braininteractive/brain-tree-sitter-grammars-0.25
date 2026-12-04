// Not fixed: type arguments that start with a generic function type; `<<` lexes as a shift.
const handleSubmit = useCallback<<K extends T>(data: K) => Promise<void>>(submit, []);
