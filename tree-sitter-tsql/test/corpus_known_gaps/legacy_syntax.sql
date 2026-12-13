SELECT o.name FROM sys.objects o (NOLOCK) INNER JOIN sys.schemas s (NOLOCK) ON s.schema_id = o.schema_id;
SELECT t.TextData FROM ::fn_trace_gettable(N'C:\traces\log.trc', DEFAULT) AS t;
SELECT a.id FROM dbo.a JOIN dbo.b JOIN dbo.c ON c.id = b.id ON b.id = a.id;
