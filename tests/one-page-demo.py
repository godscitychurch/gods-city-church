# After "npm run build:demo": folds the preview into one HTML file, dist-demo/index.html.
import glob, re
read = lambda p: open(glob.glob(p)[0], encoding='utf-8').read()
h, js, css = read('dist-demo/index.html'), read('dist-demo/assets/*.js').replace('</script', '<\\/script'), read('dist-demo/assets/*.css')
h = re.sub(r'\s*<script type="module".*?</script>', '', h)
h = re.sub(r'\s*<link rel="(stylesheet|icon|apple-touch-icon|manifest)"[^>]*>', '', h)
h = re.sub(r'<title>.*?</title>', lambda m: """<title>God's City church app</title>
    <meta name="claude:search" content="Clickable preview of a church management app with made-up people. Choose an account in the orange bar to see branches, members, attendance marking, tithes, welfare, expenses, financial reports, account approval and the public member form. Deep blue and orange, with a side menu.">""", h)
h = h.replace('</head>', '<style>' + css + '</style></head>').replace('</body>', '<script type="module">' + js + '</script></body>')
open('dist-demo/index.html', 'w', encoding='utf-8').write(h)
