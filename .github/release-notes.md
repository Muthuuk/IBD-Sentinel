# Laboratory results are read as printed, or refused with a reason

Results typed or uploaded as laboratories print them ("1,200", "1 200", ">2,000", "<30", or with the unit) are now read correctly in every box and every browser tested. Before this version, some were misread (a ferritin of 1,200 was explained as 1.2, "Low"), and some were dropped without a message. An entry that cannot be read safely is now refused with a reason, and nothing is calculated until it is corrected. Likely wrong units (haemoglobin in g/dL, temperature in Fahrenheit, stoma output in mL) are queried. Cell counts printed per microlitre are also queried. The screens show how each calprotectin result was read. New tests: tests/test_input_formats.js.
Research and teaching demonstrator, not a medical device.
