// Not fixed: a type assertion inside a destructuring assignment target.
[, firstNode as TextNode] = firstNode.splitText(offset);
