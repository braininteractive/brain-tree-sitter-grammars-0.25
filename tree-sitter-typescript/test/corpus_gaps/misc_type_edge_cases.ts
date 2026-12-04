// Not fixed (rare): a space inside `?:` of a mapped type, static index signatures,
// an anonymous abstract default class.
type Events = { [K in PluginEvent]? : any };
class Store { static [key: string]: any }
export default abstract class {}
