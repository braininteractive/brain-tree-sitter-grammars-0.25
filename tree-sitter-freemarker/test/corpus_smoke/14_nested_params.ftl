<#import "/lib/layout.ftl" as layout>
<#include "/${theme}/common/header.ftl" />
<#assign roles = ["admin", "editor"] />
<#assign labels = {"ok": "Done / saved", "err": "Failed > retry"}>
<@layout.page title="Users / List" class=["page", "wide"]>
  <#list users?filter(u -> u.active) as user>
    <#if (user.age > 18) && roles?seq_contains(user.role)>
      <a href="${base}/users/${user.id}">${user.name!"(none)"}</a><#t/>
    <#elseif user.tags[0]?? && user.tags[0] == "]">
      ${labels["err"]}
    </#if>
  </#list>
  ${ {"a": 1}["a"] } ${msg?replace("}", ")")}
</@layout.page>
[#if items[0]?has_content]first: ${items[0]}[/#if]
[@layout.note text="a/b" /]
