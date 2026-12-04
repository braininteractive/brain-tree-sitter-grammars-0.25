// Not fixed: an anonymous default function signature (declaration files). `function_signature`
// requires a `name` field; making it optional would not be additive.
export default function (directory: string, callback: (dir: string) => void): Promise<void>;
