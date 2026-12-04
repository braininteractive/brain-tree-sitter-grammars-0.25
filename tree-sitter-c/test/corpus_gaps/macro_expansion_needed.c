/* Constructs only the macro expansion makes valid; not parsed without a preprocessor. */

/* a tracepoint header: macro arguments that are parameter lists, statements and field lists */
TRACE_EVENT(sample_event,
	TP_PROTO(struct device *dev, int value),
	TP_ARGS(dev, value),
	TP_STRUCT__entry(__field(int, value) __string(name, dev_name(dev))),
	TP_fast_assign(__entry->value = value;),
	TP_printk("value=%d", __entry->value)
);

/* a lock annotation whose argument is an address expression */
static void unlock_all(struct device *dev)
	__releases(&dev->lock)
{
	spin_unlock(&dev->lock);
}

/* string-literal prefixes supplied by macro names */
void report(void) { printk(KERN_INFO DRV_PREFIX "ready\n"); }
