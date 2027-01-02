# Build a page from sections

*Kind: how-to. This page shows how to make one page of the site, one goal at a time.*

A page is an entry of the **Pages** collection in the Content Manager. Its body is a list of **sections**, shown in the order you set. The same page can be the home page of the site, a landing page, or a page of its own such as `/pricing`. It needs a title, a slug, and sections. Publishing it is covered in [Publish articles and pages](publishing.md).

## Before you start

- You can edit the Pages collection in the admin panel.
- Decide the slug. It is the address of the page: `/<slug>` in English and `/es/<slug>` in Spanish. Use lowercase letters, digits and hyphens, starting with a letter or digit, up to 64 characters.
- Check the reserved slugs below. A page with one of them can never be opened.

## 1. Create the page

1. In the Content Manager, open **Pages** and create an entry.
2. Enter the **title**. It is the page title, and also the main heading when the first section is not a hero.
3. Enter the **slug**.
4. Fill in the **SEO** block if you want to control the search and social description. Its meta title, meta description and meta image are marked as required in the schema.
5. Save. The page is a draft until you publish it.

Reserved slugs: `about`, `blog`, `privacy`, `confirm`, `account`, `drafts`, `newsletter` and `_theme`, plus `api`, `feed.xml`, `sitemap.xml` and `robots.txt`. A page with one of these slugs is never shown, because the site answers those addresses first.

## 2. Add sections

1. In the **sections** list of the page, choose to add a section. Pick its type from the list below.
2. Fill in its fields. The required ones are marked in the admin panel.
3. Choose its **variant**, which decides the layout of the section. Variants are a fixed list; a theme cannot add new ones.
4. Move the section up or down to set the order.
5. Repeat for each section.

The section types available to editors, with their variants and their required fields:

| Section | Variants | Required fields | What it shows |
| --- | --- | --- | --- |
| Hero | centered, split, full-bleed | title | The opening of the page, with an optional text, two links, a badge and a picture |
| Feature grid | grid, list, bento, numbered | none; each item needs a title | A set of features, each with a title and an optional icon, text, link and badges |
| Media showcase | left, right, stacked | title is optional; the media is required | One picture or video next to a rich text, with an optional short label, list of points and link |
| Stats | row, cards | none; each item needs a value and a label | Numbers with their labels |
| Logo cloud | row, marquee | none; each logo needs an image and a name | Logos of clients or partners, optionally linked |
| Testimonials | single, grid | none; each one needs a quote and an author | Quotes from people, with an optional role, picture, source link, company logo and rating (1 to 5, shown as text: "4 of 5") |
| Pricing | cards, table | none; each plan needs a name and, until your CMS moves the old fields, a price | Plans with their features, their prices and an optional link |
| FAQ | list, two-columns | none; each question needs an answer | Questions and answers in rich text |
| Call to action | banner, card | title | A closing message with one or two links and an optional picture |
| Post list | cards, list, featured | count | The posts, newest first unless you sort them oldest first or by title; of one category or one tag, or all |
| Newsletter | inline, card | none | A subscription form; it appears only when the site has the newsletter module on |
| Rich text | none | body | Text in Markdown |
| Code | none | code (a block with no code is left out) | Code with an optional file name, language, highlighted lines and caption |
| Table | none | at least one column (a table with none is left out) | A table of data with an optional caption and, if you set it, a header column |
| Tabs | tabs, pills | at least one tab, each with a label and a text | The same content for several cases, one panel at a time |
| Callout | note, tip, warning, danger (the field **Kind**) | body (a callout with no text is left out) | A note, a tip or a warning that stands out from the text |
| Gallery | grid, masonry, slider | items (a picture with a caption and a credit each) | Several pictures; a picture opens larger in a lightbox, and the slider shows one at a time |
| Scene | background, inline | model, poster, alt text | A 3D model, with a still picture for visitors who cannot see it |

Notes on some of them:

- **Hero** has two picture fields. **Media** is the picture beside the text in centered and split; **Background** is the picture behind the text in full-bleed, and a full-bleed hero with no background shows its media there instead. A video is never shown behind the text. The **badge** is a short label above the title, with an optional icon from the list of icons; a badge with no text is not shown.
- **Feature grid**: the **icon** of an item is a name from the list of icons, drawn in the color of the text. An image uploaded as the icon is no longer shown: once your CMS offers the list of icons in that field, pick a name. A **link** makes the title of the item a link, so its label is not shown. A **badge** is a short label, with an icon from the list or an image of your own for the mark of a brand, and it is a link when it has an address. The **numbered** variant writes the number of each item for you. The CMS offers **numbered**, and the **Icon style** of this section, from the same release as the list of icons in that field.
- **Media showcase**: the **Eyebrow** is a short label above the title. **Bullets** are short points listed under the text, each with a text and an optional icon from the list of icons; one without an icon gets a dot. A bullet with no text is not shown.
- **Pricing**: **Feature items** are the features of a plan, each with a text, **Included** (on by default) and an optional icon. A feature the plan has shows its icon or a check; one it lacks always shows a cross. **Prices** are the prices of a plan, each with a **Period** (month, year or once) and an **Amount**, shown as you write it. When a plan has a monthly and a yearly price, visitors get a switch between the two; without JavaScript they see both, each with its period. **Currency** is a code of three letters, such as `EUR`, written after each amount; without one, only the amount is shown. **Price note** ("from") goes before each amount, and **Highlight label** ("Most chosen") above the plan, in place of "Recommended". While these lists are empty, the plan shows the older **Features**, **Price** and **Period**.
- **Call to action**: **Media** is an optional picture, an illustration of the message. In the card, and in a banner with the split layout, it sits beside the text and the links on a wide screen; in any other banner, and on a phone, it sits between them. Its alternative text is the one of the media library: leave it empty when the picture only decorates.
- **Links** have a label and an address. Hero, Feature grid, Media showcase, Pricing and Call to action have them. Four fields are optional:
  - **Icon** is drawn next to the label, in the color of the text. **Icon position** puts it before the label (`start`), after it (`end`) or shows it alone (`only`); alone, the label is still read aloud by a screen reader, so write it as you would for a link with text. **Icon style** of the section draws all of them, and the icons of its bullets, in outline or filled; an icon that has no filled drawing stays in outline.
  - **External** marks a link to another site: the browser does not tell that site where the visitor comes from. The link opens in the same tab.
  - **Download** makes the browser save the file instead of opening it. It works for a file on the same address as the site; for a file on another address the browser decides. The address is used as you wrote it in every language, with no `/es` added.
- **Logo cloud**: **Treatment** `monochrome` draws the logos in shades of gray, whatever the theme. With `original` the theme decides: some themes show the logos in their own colors, others draw them gray until you point at them. The default theme, `bogota`, shows their own colors, a little faded until you point at them. The files do not change, so you can switch back at any time.
- **Post list** shows the posts of **one** category or **one** tag, or the latest posts when neither is set. Setting both is refused when you save. The **featured** variant draws the first post larger than the rest; **Show excerpt** off hides the description of each post (a list saved before the option shows it); **Sort** orders the posts newest, oldest or alphabetically by title before the list is cut at **count**. A list with no matching post shows a short sentence ("No articles to show yet."). A page can have at most four post lists that show posts; a fifth one stays empty, with no sentence, and so does a post list that comes from a reusable block.
- **Scene** needs a model file; saving is refused for a file that is neither `.glb` nor `.gltf`. Use a `.glb` file: the CMS also accepts `.gltf`, but the site leaves out a scene whose model is not `.glb`, poster included. The poster is also what visitors see while the model loads, or when their browser or their settings do not show the model.
- **Rich text** and the answers of the FAQ are written in Markdown.
- **Code** is highlighted when the site is built or served, so it needs no script to read. Choose its **language** to get the colors (bash, shell, javascript, typescript, json, yaml, xml (and HTML), css, python, sql, diff, dockerfile, ini (and TOML) or markdown); with none, or a language the site does not know, the code is shown as it is. **Highlight** lists the lines to mark by number, counted from 1. A **copy** button appears once the page has loaded in the browser, and is absent without JavaScript.
- **Table** has its **columns** (the header of each, and whether its cells sit at the start or the center) and its **rows**, each with one cell per column; the CMS refuses to save a row with another number of cells. Cells are plain text, not Markdown. **Header column** makes the first cell of each row the name of that row, which a screen reader reads with the other cells. On a narrow screen a wide table scrolls sideways inside its own box; the page does not.
- **Tabs** shows one panel at a time, each with a **label**, a text in Markdown and an optional **icon**. Do not write a heading inside the text: the label is the heading of the panel, and a CMS whose Micelio plugin is newer than 0.7.0 refuses to save one. **Variant** `pills` draws the row of tabs as buttons. Without JavaScript, and on paper, every panel shows in order under its label, so do not write "see the other tab". A reusable block does not show a tabs block yet.
- **Callout** always shows its **Kind** as a word (Note, Tip, Warning, Danger) after an **icon**; leave the icon empty to get the one of the kind. The **title** is optional and goes under the kind. Write the **body** in Markdown without headings: a CMS whose Micelio plugin is newer than 0.7.0 refuses to save one. A table with many columns reads better in a **Table** block: in a callout its words break to fit a phone. A screen reader may read a **Danger** out as soon as the page shows it, so keep that kind for what can cause harm. A reusable block does not show a callout yet.
- **FAQ**: an item with **Default open** set shows its answer open when the page loads; the others stay closed (an item saved before the field existed is closed). The page also tells search engines its questions and answers (schema.org `FAQPage` data, one for all the FAQ blocks of the page, with each answer as plain text); nothing has to be filled in for that.

## 3. Make the page the home page (optional)

The home page of the site is set in **Site settings**, in the home page field. Each language chooses its own page. Once set:

- `/` shows that page in English, and `/es` shows the page chosen in Spanish.
- The page also stays at its own address, but its canonical address is the home address.

Without a home page, `/` shows the blog. The home page can be changed at any time; see [Publish articles and pages](publishing.md) for when the change reaches visitors.

## 4. Make the page reachable

In a **dynamic** or **static** site, the header lists Home, Blog and About only. A page of your own is not in the header: link to it from another page, from a section link, or from a rich text block.

In a **landing** site (a static site with a landing profile, see [Hosting a static or landing site](../operate/static-site.md)), the navigation lists an anchor for every section of the home page that has a title. Give each section a clear title, because the title is the name of its link. The links of the hero and the call to action sections come after them, except those with **Download** on, which stay in their section only.

## 5. Translate the page

A page has one entry per language. In the Spanish version of the entry:

- Translate the title, the sections and the SEO block.
- Give it its own **slug**. The address is `/es/<slug>`, and the language switcher of the site goes to the translated slug.

A page in one language only is not shown in the other language, and the other language's address answers with "not found".

## 6. Check before you publish

- Every section has its required fields. Saving a draft can be incomplete; publishing checks the required fields.
- The post list does not name both a category and a tag.
- The scene's model is a `.glb` file.
- The slug is not in the reserved list.
- The home page field points to the right page in each language, if you use one.

When these are true, publish the page as described in [Publish articles and pages](publishing.md).
