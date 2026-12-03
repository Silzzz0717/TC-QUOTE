on run argv
  try
    set suggestedName to item 1 of argv
    set chosenFile to choose file name with prompt "保存报价 PDF" default name suggestedName
    return POSIX path of chosenFile
  on error number -128
    return ""
  end try
end run
