# CodeFolio Date & Time

CodeFolio owns the recipes, examples, input formats, and the Toronto timezone
choice. The pinned TryPane worker runs strict date parsing, UTC date formatting,
and UTC-to-zone conversion in C#, JavaScript, Python, and Go. The Toronto recipe
still accepts inputs from 1970 onward. Go and Python share the Toronto TZif
asset extracted from the build's pinned Go SDK. TryPane does not hardcode
Toronto or execute editable date/time code.

Select **Use the previous Date & Time runner** (or add `trypane-date=0`) to
compare using the same recipe and platform.
