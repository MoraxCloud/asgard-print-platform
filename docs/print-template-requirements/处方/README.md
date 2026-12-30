# 处方笺（布局容器嵌套表格）

状态：待验收

版式样例：[image.png](image.png)；数据分层说明：[chuf.md](chuf.md)。

模板：[template-prescription-groups.json](../../../demos/templates/template-prescription-groups.json)  
示例数据：[sample-data.json](sample-data.json)

## 结构

- 一组药品对应一个动态布局容器实例，按 `groups` 循环；疗程、用法、频次挂在组上。
- 组内嵌套表格按 `lines` 循环出药品行：药品说明、发药数量、疗程三列。
- 疗程格取组字段并开启按值合并，同组多行只显示一次且垂直居中；组间是不同表格实例，不跨组合并。
- 用法放在嵌套表 footer 行，跨前两列。嵌套表关闭分页，一组药品连同用法作为整体换页。
- 页眉每页重复；金额与签字区只在末页输出。

## 数据约定

组级字段 `usage`、`frequency`、`courseDays` 不与 `lines` 字段重名。表格数据行继承外层组上下文，行内字段会覆盖同名的组字段。
