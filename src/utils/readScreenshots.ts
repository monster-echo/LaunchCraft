export async function readScreenshots(files: File[], remaining: number, zh: boolean) {
  if (files.length > remaining)
    throw new Error(
      zh ? `还能添加 ${remaining} 张，请重新选择。` : `Room for ${remaining} more. Select fewer images.`
    );
  return Promise.all(
    files.map(async (file) => {
      if (
        !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
        file.size > 6 * 1024 * 1024
      ) {
        throw new Error(
          file.name +
            (zh ? ' 需要是 6 MB 以内的 PNG、JPG 或 WebP。' : ' must be a PNG, JPG or WebP up to 6 MB.')
        );
      }
      try {
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        const img = new Image();
        img.src = data;
        await img.decode();
        return data;
      } catch {
        throw new Error((zh ? '图片无法读取，请检查文件 ' : 'Cannot read image ') + file.name);
      }
    })
  );
}
