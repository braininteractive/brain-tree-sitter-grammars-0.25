/** <module> Queue utilities

This module provides a simple FIFO queue built on difference lists.

@author Example Author
@license MIT
*/

:- module(queue, [empty_queue/1, enqueue/3, dequeue/3]).

%!  empty_queue(-Queue) is det.
%
%   True when Queue is an empty queue.

empty_queue(Q-Q).

%!  enqueue(+Item, +Queue0, -Queue) is det.
%
%   Add Item at the back of Queue0.
%
%   @arg Item  the element to add
%   @see dequeue/3

enqueue(X, Q-[X|T], Q-T).

%!  dequeue(-Item, +Queue0, -Queue) is semidet.
%   Remove the front Item; fails on an empty queue.

dequeue(X, [X|Q]-T, Q-T).

%%  old_style(+X) is det.
%   An older PlDoc style comment.

old_style(_).

/**
 * Block-style documentation comment for a predicate.
 * @param N a number
 */
doc_block(N) :- integer(N).
