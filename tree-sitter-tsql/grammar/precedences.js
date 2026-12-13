module.exports = {

  precedences: $ => [
    [$.udt_elem, $.full_column_name]
    ,[$.go_statement, $.keyword]
    ,[$.func_proc_name_server_database_schema, $.func_proc_name_database_schema, $.func_proc_name_schema, $.full_column_name]
    //NOTE (fork): `FROM f(...)` is a table-valued function call, not a table followed by a parenthesized statement
    ,[$.func_proc_name_server_database_schema, $.func_proc_name_database_schema, $.func_proc_name_schema, $.full_table_name]
  ],
}
