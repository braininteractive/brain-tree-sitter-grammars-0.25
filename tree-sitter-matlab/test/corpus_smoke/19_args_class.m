% Class-based name-value arguments in an arguments block.
function makeLine(x, y, lineOpts)
arguments
    x double
    y double
    lineOpts.?matlab.graphics.chart.primitive.Line
end
plot(x, y, lineOpts);
end
