================================================================================
A comma is part of a name in target and prerequisite lists
================================================================================

.PHONY: fluent-bit-image, fluent-bit-push, fluent-bit-test
x: y,z $(A),w | o,
include a,b.mk

--------------------------------------------------------------------------------

(makefile
  (rule
    (targets
      (word))
    normal: (prerequisites
      (concatenation
        (word)
        (word))
      (concatenation
        (word)
        (word))
      (word)))
  (rule
    (targets
      (word))
    normal: (prerequisites
      (concatenation
        (word)
        (word)
        (word))
      (concatenation
        (variable_reference
          (word))
        (word)
        (word)))
    order_only: (prerequisites
      (concatenation
        (word)
        (word))))
  (include_directive
    filenames: (list
      (concatenation
        (word)
        (word)
        (word)))))
