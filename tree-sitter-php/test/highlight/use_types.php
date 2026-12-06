<?php

use function foo, Bar\baz as qux;
//           ^^^ @function
//                ^^^ @module
//                    ^^^ @function
//                           ^^^ @function

use const FOO, Bar\BAZ;
//        ^^^ @constant
//             ^^^ @module
//                 ^^^ @constant
