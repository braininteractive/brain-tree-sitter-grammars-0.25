/* Macro-generated rows with no comma between them (the macro supplies it). Inside a conditional
   block of an initializer each row is kept as a call_expression followed by a MISSING ","; outside
   a conditional, as upstream, the rows end up in an ERROR. Not parseable without expanding macros. */
static const struct pin_config pins[] = {
#ifdef CONFIG_PIN_MUX
    PIN_CFG(GPIO0, 0, 0xf)
    PIN_CFG(GPIO1, 4, 0xf)
#endif
    PIN_CFG(GPIO2, 8, 0xf)
    PIN_CFG(GPIO3, 12, 0xf)
};
